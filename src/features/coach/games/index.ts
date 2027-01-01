import { useAtomValue } from "jotai";
import { useEffect, useMemo } from "react";
import useSWR from "swr";
import { sessionsAtom } from "@/state/atoms";
import type { ReviewSummary } from "../contract";
import { type StoredGame, storedGames } from "./library";
import { gamePgn as makeGamePgn } from "./pgn";
import {
    engineAtom,
    GAMES_KEY,
    importAtom,
    loadReviews,
    pausedAtom,
    queueAtom,
    REVIEWS_KEY,
    reviewPending,
    syncGames,
} from "./queue";

export { cancelReview, importPgn, requestReview, setReviewsPaused, syncGames } from "./queue";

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

    useEffect(() => {
        if (accounts !== "") void syncGames();
    }, [accounts]);
    useEffect(() => {
        if (engine) void reviewPending();
    }, [engine]);
}

/** Las 200 últimas partidas de cada origen, de la más reciente a la más antigua. */
export function useImportedGames(): { games: ImportedGame[]; isLoading: boolean } {
    const sessions = useAtomValue(sessionsAtom);
    const { waiting, reviewing, failed } = useAtomValue(queueAtom);
    const { data: stored, isLoading } = useSWR([GAMES_KEY, sessions], () => storedGames(sessions));
    const { data: reviews } = useSWR(REVIEWS_KEY, loadReviews);

    const games = useMemo(() => {
        const queued = new Set(waiting.map((job) => job.stored.key));
        const state = (key: string): ReviewState => {
            if (key === reviewing) return { type: "reviewing" };
            if (queued.has(key)) return { type: "queued" };
            if (key in failed) return { type: "failed", error: failed[key] };
            const summary = reviews?.get(key);
            return summary ? { type: "reviewed", summary } : { type: "pending" };
        };
        return (stored ?? []).map((game) => ({ ...game, review: state(game.key) }));
    }, [stored, reviews, waiting, reviewing, failed]);

    return { games, isLoading };
}

export function useImportStatus() {
    return {
        ...useAtomValue(importAtom),
        paused: useAtomValue(pausedAtom),
        engineMissing: useAtomValue(engineAtom) === undefined,
    };
}
