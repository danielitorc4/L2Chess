import { error as logError } from "@tauri-apps/plugin-log";
import { atom, getDefaultStore } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { mutate } from "swr";
import { commands } from "@/bindings";
import { databaseConversionStateAtom, enginesAtom, sessionsAtom } from "@/state/atoms";
import type { LocalEngine } from "@/utils/engines";
import type { ReviewSummary, Side } from "../contract";
import { importPgnText, type StoredGame, storedGames, syncAccounts } from "./library";
import { toReview } from "./pgn";

/**
 * Partidas de cada origen que se analizan solas. La primera descarga puede
 * traer miles, que serían días de motor: las demás se analizan si se piden.
 */
const AUTOMATIC = 100;
/** Fallos seguidos que indican que el problema es el motor, no la partida. */
const MAX_FAILURES = 3;

export const GAMES_KEY = "coach-games";
export const REVIEWS_KEY = "coach-reviews";

type Job = { stored: StoredGame; player: Side };

export const queueAtom = atom<{
    waiting: Job[];
    reviewing: string | null;
    failed: Record<string, string>;
}>({ waiting: [], reviewing: null, failed: {} });
export const importAtom = atom<{ importing: boolean; error: string | null }>({
    importing: false,
    error: null,
});
export const pausedAtom = atomWithStorage("coach-reviews-paused", false, undefined, {
    getOnInit: true,
});
export const engineAtom = atom((get) => findEngine(get));

const store = getDefaultStore();

function findEngine(get: typeof store.get): LocalEngine | undefined {
    const local = (get(enginesAtom) ?? []).filter((engine) => engine.type === "local");
    return local.find((engine) => /stockfish/i.test(engine.name)) ?? local[0];
}

/** Las importaciones van de una en una: todas escriben en las mismas bases. */
let imports: Promise<unknown> = Promise.resolve();

function runImport<T>(task: () => Promise<T>): Promise<T> {
    const result = imports.then(async () => {
        store.set(importAtom, { importing: true, error: null });
        try {
            return await task();
        } catch (cause) {
            store.set(importAtom, (state) => ({ ...state, error: message(cause) }));
            throw cause;
        } finally {
            store.set(importAtom, (state) => ({ ...state, importing: false }));
            // `convert_pgn` enciende el aviso de conversión y deja apagarlo a quien lo llama.
            store.set(databaseConversionStateAtom, (state) => ({
                ...state,
                inProgress: false,
                totalGames: 0,
                elapsedSeconds: 0,
                sourceFileName: null,
            }));
        }
    });
    const log = (cause: unknown) => void logError(`Import failed: ${message(cause)}`);
    imports = result.catch(log).then(refresh).catch(log);
    return result;
}

async function refresh() {
    await mutate((key) => Array.isArray(key) && key[0] === GAMES_KEY);
    await enqueueRecent();
}

/** Trae las partidas nuevas de las cuentas conectadas. */
export function syncGames(): Promise<void> {
    return runImport(async () => {
        const errors = await syncAccounts(store.get(sessionsAtom));
        if (errors.length > 0) {
            const error = errors.join("\n");
            void logError(`Could not sync games: ${error}`);
            store.set(importAtom, (state) => ({ ...state, error }));
        }
    });
}

/** Importa un PGN. Devuelve cuántas partidas no estaban ya. */
export function importPgn(text: string): Promise<number> {
    return runImport(() => importPgnText(text));
}

export async function loadReviews(): Promise<Map<string, ReviewSummary>> {
    const result = await commands.reviewedGames();
    if (result.status === "error") throw new Error(result.error);
    return new Map(result.data.map((summary) => [summary.key, summary]));
}

async function enqueueRecent() {
    const games = await storedGames(store.get(sessionsAtom));
    const reviewed = await loadReviews();
    const { waiting, reviewing, failed } = store.get(queueAtom);
    const skip = new Set([
        ...reviewed.keys(),
        ...waiting.map(({ stored }) => stored.key),
        reviewing,
    ]);
    const counts = { lichess: 0, chesscom: 0, pgn: 0 };
    const jobs: Job[] = [];
    for (const stored of games) {
        if (counts[stored.source]++ >= AUTOMATIC) continue;
        if (stored.player === null || skip.has(stored.key) || stored.key in failed) continue;
        jobs.push({ stored, player: stored.player });
    }
    store.set(queueAtom, (queue) => ({ ...queue, waiting: [...queue.waiting, ...jobs] }));
    void reviewPending();
}

/** Pone una partida la primera. `player` hace falta si no se reconoce al usuario. */
export function requestReview(stored: StoredGame, player: Side | null = stored.player) {
    if (player === null) throw new Error("The side to review is required");
    store.set(queueAtom, ({ waiting, reviewing, failed }) => {
        const { [stored.key]: _, ...others } = failed;
        return {
            reviewing,
            failed: others,
            waiting: [
                { stored, player },
                ...waiting.filter((job) => job.stored.key !== stored.key),
            ],
        };
    });
    void reviewPending();
}

/** La saca de la cola. La que se está analizando termina. */
export function cancelReview(key: string) {
    store.set(queueAtom, (queue) => ({
        ...queue,
        waiting: queue.waiting.filter((job) => job.stored.key !== key),
    }));
}

export function setReviewsPaused(paused: boolean) {
    store.set(pausedAtom, paused);
    void reviewPending();
}

/** Analiza lo que haya en cola, de una en una. Si ya está en marcha, no hace nada. */
export async function reviewPending() {
    let failures = 0;
    while (store.get(queueAtom).reviewing === null && !store.get(pausedAtom)) {
        const engine = store.get(engineAtom);
        const [job, ...waiting] = store.get(queueAtom).waiting;
        if (!engine || !job) return;
        const { key } = job.stored;
        store.set(queueAtom, (queue) => ({ ...queue, waiting, reviewing: key }));
        try {
            await review(engine.path, job);
            failures = 0;
            store.set(queueAtom, (queue) => ({ ...queue, reviewing: null }));
        } catch (cause) {
            failures++;
            void logError(`Could not review ${key}: ${message(cause)}`);
            store.set(queueAtom, (queue) => ({
                reviewing: null,
                failed: { ...queue.failed, [key]: message(cause) },
                waiting: failures < MAX_FAILURES ? queue.waiting : [],
            }));
        }
        void mutate(REVIEWS_KEY);
    }
}

async function review(engine: string, { stored, player }: Job) {
    const { review: game, fens } = toReview(stored.game, player);
    const opening = await commands.getOpeningFromFens(fens);
    if (opening.status === "ok") game.opening = opening.data;
    const result = await commands.reviewGame(engine, game);
    if (result.status === "error") throw new Error(result.error);
}

function message(cause: unknown): string {
    return cause instanceof Error ? cause.message : String(cause);
}
