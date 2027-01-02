import { atom, useAtom, useAtomValue } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import useSWR, { useSWRConfig } from "swr";
import { commands } from "@/bindings";
import { enginesAtom } from "@/state/atoms";
import type { TreeStoreState } from "@/state/store/tree";
import type { Engine, LocalEngine } from "@/utils/engines";
import { unwrap } from "@/utils/unwrap";
import type { EngineSettings, Language, Level } from "./contract";
import { atomPerProfile } from "./profiles";
import { memoryAtom, threadsAtom } from "./resources";
import { refreshReviews } from "./review";

/** Etiqueta PGN de las partidas contra el motor en las que se ha pedido ayuda. */
const ASSISTED_TAG = "Assisted";

export const coachLevelAtom = atomPerProfile(
    "coach-levels",
    atomWithStorage<Level>("coach-level", "intermediate"),
);

/** El Stockfish instalado más reciente. Las reglas están ajustadas a sus valoraciones. */
export function findStockfish(engines: Engine[]): LocalEngine | undefined {
    return engines
        .filter((e): e is LocalEngine => e.type === "local" && /stockfish/i.test(e.name))
        .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0];
}

/** El motor con los recursos que le da el usuario. Nulo si no está instalado. */
export const engineAtom = atom((get): EngineSettings | undefined => {
    const engine = findStockfish(get(enginesAtom) ?? []);
    return engine && { path: engine.path, threads: get(threadsAtom), memoryMb: get(memoryAtom) };
});

/** Fuera del castellano se explica en inglés: son los dos idiomas de `coach`. */
export function coachLanguage(appLanguage: string): Language {
    return appLanguage.startsWith("es") ? "es" : "en";
}

/** La marca va en la propia partida para que se conserve al guardarla. */
export function markAssisted({ headers, setHeaders }: TreeStoreState) {
    if (isAssisted(headers)) return;
    setHeaders({ ...headers, other: { ...headers.other, [ASSISTED_TAG]: "1" } });
}

export function isAssisted(headers: TreeStoreState["headers"]): boolean {
    return headers.other?.[ASSISTED_TAG] === "1";
}

/** Fuera del panel, que se vuelve a montar al pasar de sencillo a experto. */
const askedAtom = atom<string | null>(null);

/**
 * Explicación de `move` (UCI) jugada en `fen`. No pide nada hasta llamar a
 * `explain`, y al cambiar de jugada deja de mostrar la anterior. `place` es la
 * pestaña: lo pedido en una no se enseña en otra.
 */
export function useExplain(place: string, fen: string, move: string | null) {
    const { i18n } = useTranslation();
    const level = useAtomValue(coachLevelAtom);
    const language = coachLanguage(i18n.language);
    const engine = useAtomValue(engineAtom);

    const key = [fen, move, level, language, engine?.path].join("|");
    const question = `${place}|${key}`;
    const [asked, setAsked] = useAtom(askedAtom);
    const ready = move !== null && engine !== undefined;
    const { mutate: mutateAll } = useSWRConfig();
    const { data, error, isValidating, mutate } = useSWR(
        ready && asked === question ? ["explain", key] : null,
        async () => {
            const result = await commands.explainMove(engine!, {
                fen,
                move: move!,
                level,
                language,
            });
            if (result.status === "error") throw new Error(result.error);
            // Antes de enseñarla: el tablero tiene que decir lo mismo.
            await refreshReviews(mutateAll);
            return result.data;
        },
        // Al volver a una jugada se pregunta otra vez, sin gasto: está guardada, y
        // el análisis de la partida puede haberla cambiado mientras tanto.
        { shouldRetryOnError: false, revalidateOnFocus: false, revalidateOnReconnect: false },
    );

    const setDoubtful = async (doubtful: boolean) => {
        if (!data) return;
        unwrap(await commands.flagExplanation(data.id, doubtful));
        await mutate({ ...data, doubtful }, { revalidate: false });
    };

    return {
        explain: useCallback(() => {
            setAsked(question);
            // Volver a pulsar tras un fallo lo intenta otra vez.
            if (error) void mutate();
        }, [question, setAsked, error, mutate]),
        /** `StoredExplanation`: trae también `reasonFound` y `doubtful`. */
        result: data,
        setDoubtful,
        error: error as Error | undefined,
        isLoading: isValidating,
        hasEngine: engine !== undefined,
    };
}
