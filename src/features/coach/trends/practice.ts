import { notifications } from "@mantine/notifications";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { activeTabAtom, puzzleThemeAtom, selectedPuzzleDbAtom, tabsAtom } from "@/state/atoms";
import { createTab } from "@/utils/tabs";
import type { Exercise } from "../contract";
import type { Belongs, TrendGame } from "./trends";

/** Los ejercicios de una tanda. */
const BATCH = 10;

export type MistakeRef = { gameKey: string; ply: number };

/** Hasta `BATCH` errores del patrón, distintos cada vez. Van primero los de las partidas que más pesan. */
export function pickMistakes(
    games: TrendGame[],
    belongs: Belongs,
    random: () => number = Math.random,
): MistakeRef[] {
    return games
        .flatMap((game) =>
            game.moves
                .filter((move) => move.error !== null && belongs(move, game))
                .map(({ ply }) => ({
                    gameKey: game.key,
                    ply,
                    weight: game.weight,
                    order: random(),
                })),
        )
        .sort((a, b) => b.weight - a.weight || a.order - b.order)
        .slice(0, BATCH)
        .map(({ gameKey, ply }) => ({ gameKey, ply }));
}

/** El resumen de las tendencias no guarda las líneas: se leen al ir a practicar. */
export async function loadExercises(refs: MistakeRef[]): Promise<Exercise[]> {
    const keys = [...new Set(refs.map(({ gameKey }) => gameKey))];
    const reviews = new Map(
        await Promise.all(
            keys.map(async (key) => {
                const review = await commands.getGameReview(key);
                if (review.status === "error") throw new Error(review.error);
                return [key, review.data] as const;
            }),
        ),
    );
    return refs.flatMap(({ gameKey, ply }) => {
        const mistake = reviews.get(gameKey)?.mistakes.find((mistake) => mistake.ply === ply);
        // Sin la segunda línea no se sabe qué era mejor.
        if (!mistake || mistake.lines.length < 2) return [];
        const { fen, move, verdict, phase, lines } = mistake;
        const key = `${gameKey}#${ply}`;
        return [{ key, gameKey, ply, fen, move, verdict, phase, lines, times: 1, card: null }];
    });
}

/** Abre los ejercicios de En Croissant con un tema de Lichess elegido. */
export function useOpenPuzzles() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const database = useAtomValue(selectedPuzzleDbAtom);
    const setTheme = useSetAtom(puzzleThemeAtom);
    const setTabs = useSetAtom(tabsAtom);
    const setActiveTab = useSetAtom(activeTabAtom);

    return async (theme: string) => {
        // Sin base, o si no se puede leer, la propia pantalla de ejercicios dice qué hacer.
        const themes = database ? await commands.getPuzzleThemes(database) : null;
        if (themes?.status === "ok" && !themes.data.includes(theme)) {
            notifications.show({ message: t("Coach.Style.NoTheme") });
        }
        setTheme(theme);
        await createTab({
            tab: { name: t("Home.PuzzleTraining"), type: "puzzles" },
            setTabs,
            setActiveTab,
        });
        navigate({ to: "/" });
    };
}
