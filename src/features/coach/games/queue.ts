import { error as logError } from "@tauri-apps/plugin-log";
import { atom, getDefaultStore } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { mutate } from "swr";
import { commands } from "@/bindings";
import { databaseConversionStateAtom, sessionsAtom } from "@/state/atoms";
import type { EngineSettings, ReviewSummary, Side } from "../contract";
import { engineAtom } from "../explain";
import { timeFactor } from "../resources";
import { importPgnText, type StoredGame, storedGames, syncAccounts } from "./library";
import { reviewInterest } from "./pace";
import { toReview } from "./pgn";

/** La lista enseña las 200 últimas de cada origen: más allá tardaría horas. */
export const MAX_REVIEW_LIMIT = 200;
/** Fallos seguidos que indican que el problema es el motor, no la partida. */
const MAX_FAILURES = 3;

export const GAMES_KEY = "coach-games";
export const REVIEWS_KEY = "coach-reviews";

/** `manual`: la ha pedido el usuario, no depende del límite. */
type Job = { stored: StoredGame; player: Side; manual: boolean };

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
/** Cuántas partidas se analizan sin pedirlo. */
export const reviewLimitAtom = atomWithStorage("coach-review-limit", 50, undefined, {
    getOnInit: true,
});
/** Segundos por media jugada en este equipo, con `timeFactor` 1. Nulo hasta analizar una partida. */
export const reviewSpeedAtom = atomWithStorage<number | null>(
    "coach-review-speed",
    null,
    undefined,
    { getOnInit: true },
);

const store = getDefaultStore();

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

/** Una lista y no un `Map`: SWR da por iguales dos `Map` y descartaría el nuevo. */
export async function loadReviews(): Promise<ReviewSummary[]> {
    const result = await commands.reviewedGames();
    if (result.status === "error") throw new Error(result.error);
    return result.data;
}

/**
 * Las `count` que más interesa analizar: las de más tiempo y
 * las más recientes. Solo si se sabe con qué bando jugó el usuario.
 */
export function gamesToReview<T extends StoredGame>(games: T[], count: number) {
    return games
        .filter((game): game is T & { player: Side } => game.player !== null)
        .sort((a, b) => reviewInterest(b.game) - reviewInterest(a.game))
        .slice(0, count);
}

/** Rehace la parte automática de la cola. Las pedidas a mano no se tocan. */
async function enqueueRecent() {
    // Puede terminar mientras se consulta qué hay analizado.
    const { reviewing: running } = store.get(queueAtom);
    const games = await storedGames(store.get(sessionsAtom));
    const reviews = await loadReviews();
    const reviewed = reviews.filter((review) => !review.outdated).map((review) => review.key);
    const outdated = new Set(reviews.filter((r) => r.outdated).map((review) => review.key));
    store.set(queueAtom, ({ waiting, reviewing, failed }) => {
        const manual = waiting.filter((job) => job.manual);
        const skip = new Set([
            ...reviewed,
            ...manual.map(({ stored }) => stored.key),
            ...Object.keys(failed),
            running,
            reviewing,
        ]);
        const automatic = gamesToReview(games, store.get(reviewLimitAtom))
            .filter((stored) => !skip.has(stored.key))
            // Las que no tienen ningún análisis van antes que las que solo se repiten.
            .sort((a, b) => Number(outdated.has(a.key)) - Number(outdated.has(b.key)))
            .map((stored) => ({ stored, player: stored.player, manual: false }));
        return { waiting: [...manual, ...automatic], reviewing, failed };
    });
    void reviewPending();
}

export function setReviewLimit(count: number) {
    store.set(reviewLimitAtom, Math.min(Math.max(0, Math.round(count)), MAX_REVIEW_LIMIT));
    imports = imports
        .then(enqueueRecent)
        .catch((cause) => logError(`Could not update the queue: ${message(cause)}`));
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
                { stored, player, manual: true },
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
            await review(engine, job);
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
        // Lo que esté a la vista de esa partida, tablero y explicación, cambia a la vez.
        void mutate((key) => Array.isArray(key) && ["coach-review", "explain"].includes(key[0]));
    }
}

async function review(engine: EngineSettings, { stored, player }: Job) {
    const { review: game, fens } = toReview(stored.game, player);
    const opening = await commands.getOpeningFromFens(fens);
    if (opening.status === "ok") game.opening = opening.data;
    const start = performance.now();
    const result = await commands.reviewGame(engine, game);
    if (result.status === "error") throw new Error(result.error);
    if (game.moves.length === 0) return;
    const seconds = (performance.now() - start) / 1000;
    const speed = seconds / game.moves.length / timeFactor(engine.threads);
    // Pesa más lo reciente, por si cambia el motor o lo ocupado que está el equipo.
    store.set(reviewSpeedAtom, (known) => (known === null ? speed : known * 0.8 + speed * 0.2));
}

function message(cause: unknown): string {
    return cause instanceof Error ? cause.message : String(cause);
}
