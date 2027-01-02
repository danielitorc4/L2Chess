import { useAtomValue } from "jotai";
import { useEffect, useMemo, useRef } from "react";
import useSWR from "swr";
import { sessionsAtom } from "@/state/atoms";
import type { ReviewSummary } from "../contract";
import { engineAtom } from "../explain";
import { activeProfileAtom, useProfileKey } from "../profiles";
import { threadsAtom, timeFactor } from "../resources";
import { type StoredGame, storedGames } from "./library";
import { gameWeight } from "./pace";
import { gamePgn as makeGamePgn } from "./pgn";
import {
    GAMES_KEY,
    importAtom,
    loadReviews,
    pausedAtom,
    queueAtom,
    reviewSpeedAtom,
    REVIEWS_KEY,
    reviewPending,
    syncGames,
    updateQueue,
} from "./queue";

export {
    cancelReview,
    chooseReviews,
    importPgn,
    requestReview,
    setReviewsPaused,
    syncGames,
} from "./queue";
export { type GameNotes, useGameNotes } from "./notes";
export { gameWeight } from "./pace";

export type ReviewState =
    | { type: "pending" }
    | { type: "queued" }
    | { type: "reviewing" }
    | { type: "reviewed"; summary: ReviewSummary }
    | { type: "failed"; error: string };

export type ImportedGame = StoredGame & { review: ReviewState };

export const gamePgn = ({ game }: StoredGame) => makeGamePgn(game);

/** Importa y analiza en segundo plano. Se usa una sola vez, en la raíz de la app. */
export function useBackgroundReviews() {
    const sessions = useAtomValue(sessionsAtom);
    const engine = useAtomValue(engineAtom);
    const accounts = sessions.map((s) => `${s.lichess?.username}/${s.chessCom?.username}`).join();

    const profile = useProfileKey();
    const synced = useRef("");

    useEffect(() => {
        // Se descargan las de todos los perfiles: al cambiar solo hay que rehacer la cola.
        if (accounts === synced.current) {
            updateQueue();
            return;
        }
        synced.current = accounts;
        if (accounts !== "") void syncGames();
    }, [accounts, profile]);
    useEffect(() => {
        if (engine) void reviewPending();
    }, [engine]);
}

/** Las 200 últimas partidas de cada origen del perfil en uso y las que más interesa analizar, de la más reciente a la más antigua. */
export function useImportedGames(): {
    games: ImportedGame[];
    isLoading: boolean;
    /** No se han podido leer los análisis guardados. */
    reviewsError: Error | undefined;
} {
    const sessions = useAtomValue(sessionsAtom);
    const { waiting, reviewing, failed } = useAtomValue(queueAtom);
    const own = useAtomValue(activeProfileAtom)?.sessions ?? [];
    const { data: stored, isLoading } = useSWR([GAMES_KEY, own, sessions], () =>
        storedGames(own, sessions),
    );
    const { data: reviews, error: reviewsError } = useSWR(REVIEWS_KEY, loadReviews);

    const games = useMemo(() => {
        const summaries = new Map(reviews?.map((summary) => [summary.key, summary]));
        const queued = new Set(waiting.map((job) => job.stored.key));
        const state = (key: string): ReviewState => {
            // Mientras se repite un análisis, el anterior sigue a la vista.
            const summary = summaries.get(key);
            if (summary) return { type: "reviewed", summary };
            if (key === reviewing) return { type: "reviewing" };
            if (queued.has(key)) return { type: "queued" };
            if (key in failed) return { type: "failed", error: failed[key] };
            return { type: "pending" };
        };
        return (stored ?? []).map((game) => ({ ...game, review: state(game.key) }));
    }, [stored, reviews, waiting, reviewing, failed]);

    return { games, isLoading, reviewsError };
}

export function useImportStatus() {
    const { waiting, reviewing } = useAtomValue(queueAtom);
    return {
        ...useAtomValue(importAtom),
        /** Partidas en cola, con la que se está analizando. */
        waiting: waiting.length + (reviewing === null ? 0 : 1),
        paused: useAtomValue(pausedAtom),
        engineMissing: useAtomValue(engineAtom) === undefined,
    };
}

/** Medido en la nube, con cuatro núcleos. Solo se usa hasta la primera partida. */
const TYPICAL_SPEED = 1;

/** Segundos por media jugada con los núcleos elegidos. Falta medirla si `measured` es falso. */
export function useReviewSpeed() {
    const speed = useAtomValue(reviewSpeedAtom);
    const threads = useAtomValue(threadsAtom);
    return { speed: (speed ?? TYPICAL_SPEED) * timeFactor(threads), measured: speed !== null };
}

export type Order = "recent" | "weight";

/** Las partidas que se pueden marcar para analizar, en el orden elegido. */
export function useReviewable(order: Order): ImportedGame[] {
    const { games } = useImportedGames();
    return useMemo(() => {
        const offered = games.filter(
            ({ player, review }) =>
                player !== null && review.type !== "reviewed" && review.type !== "reviewing",
        );
        if (order === "recent") return offered;
        // El orden es estable: a igual peso, siguen antes las más recientes.
        return offered.toSorted(
            (a, b) => gameWeight(b.game.time_control) - gameWeight(a.game.time_control),
        );
    }, [games, order]);
}

/** Cuánto tardaría en analizar esas partidas. */
export function useReviewEstimate(games: StoredGame[]): {
    seconds: number;
    /** Falso si aún no se ha medido este equipo. */
    measured: boolean;
} {
    const { speed, measured } = useReviewSpeed();
    const moves = games.reduce((total, { game }) => total + (game.ply_count ?? 0), 0);
    return { seconds: moves * speed, measured };
}
