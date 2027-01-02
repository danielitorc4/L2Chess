import { useAtomValue } from "jotai";
import { useMemo } from "react";
import useSWR from "swr";
import useSWRImmutable from "swr/immutable";
import { commands } from "@/bindings";
import { referenceDbAtom, sessionsAtom } from "@/state/atoms";
import { unwrap } from "@/utils/unwrap";
import type { RepertoireMove, Side } from "../../contract";
import { engineAtom } from "../../explain";
import { useImportedGames } from "../../games";
import { activeProfileAtom, playerNames } from "../../profiles";
import { missingGames } from "../../trends/trends";
import { useTrendGames } from "../../trends/useTrendGames";
import { loadOpening, useRatings } from "../stats";
import { type Coverage, facedReplies, findGaps, type Gap, type Reply } from "./gaps";
import { type Played, readPlayed } from "./played";
import { propose } from "./proposals";

/** Con menos partidas de Lichess en una posición, se miran las propias. */
const MIN_STATS = 100;

/** Las respuestas elegidas por el perfil en uso, y cómo cambiarlas. */
export function useChosenMoves() {
    const players = playerNames(useAtomValue(activeProfileAtom)?.sessions ?? []);
    const { data, error, mutate } = useSWR<RepertoireMove[], Error>(
        ["coach-repertoire", ...players],
        async () => unwrap(await commands.repertoire(players)),
    );
    return {
        chosen: data,
        error,
        choose: async (move: RepertoireMove) => {
            unwrap(await commands.saveRepertoireMove(players, move));
            await mutate();
        },
        remove: async (position: string) => {
            unwrap(await commands.removeRepertoireMove(players, position));
            await mutate();
        },
    };
}

/** Lo que juega el perfil en uso. Sin definir mientras se lee. */
function usePlayed(): { data: Record<Side, Played> | undefined; error: Error | undefined } {
    const { games, isLoading } = useImportedGames();
    const trends = useTrendGames();
    // Sin los análisis se sabe igualmente qué juega, aunque no si falla.
    const ready = !isLoading && (trends.games !== undefined || trends.error !== undefined);
    const errors = useMemo(
        () =>
            new Map(
                trends.games?.map(({ key, moves }) => [
                    key,
                    new Set(moves.filter(({ error }) => error !== null).map(({ ply }) => ply)),
                ]),
            ),
        [trends.games],
    );
    return useSWRImmutable<Record<Side, Played>, Error>(
        ready ? ["coach-played", errors, ...games.map(({ key }) => key)] : null,
        () => readPlayed(games, errors),
        { keepPreviousData: true },
    );
}

export type Report = Coverage & {
    /** De dónde salen las respuestas del rival. */
    source: "lichess" | "own";
    /** Por qué no son todas de Lichess. */
    problem: "session" | "connection" | null;
};

export function useGaps(side: Side, depth: number, chosen: RepertoireMove[] | undefined) {
    const { data: games, error: readError } = usePlayed();
    const ratings = useRatings("own");
    const token = useLichessToken();
    const played = games?.[side];
    const missing = played && missingGames([played.weight]);
    const answers = chosen?.map(({ position, san }) => `${position}|${san}`).join();
    const { data, error } = useSWRImmutable<Report, Error>(
        played && chosen && missing === 0
            ? ["coach-gaps", played.moves, side, depth, ratings.join(), token, answers]
            : null,
        async () => {
            let problem: Report["problem"] = null;
            let source: Report["source"] = "own";
            const repliesTo = async (fen: string): Promise<Reply[]> => {
                const stats = await loadOpening({
                    fen,
                    source: "players",
                    ratings,
                    speed: "slow",
                    // Tras un fallo no se insiste: lo ya descargado sigue valiendo.
                    token: problem ? undefined : token,
                    database: null,
                });
                problem ??= stats.problem;
                const counts = stats.moves.map(({ san, white, draws, black }) => ({
                    san,
                    games: white + draws + black,
                }));
                const total = counts.reduce((sum, { games }) => sum + games, 0);
                if (total < MIN_STATS) return facedReplies(played!, fen);
                source = "lichess";
                return counts.map(({ san, games }) => ({ san, share: games / total }));
            };
            const coverage = await findGaps({
                side,
                depth,
                played: played!,
                chosen: new Map(chosen!.map(({ position, san }) => [position, san])),
                repliesTo,
            });
            return { ...coverage, source, problem };
        },
        { shouldRetryOnError: false },
    );
    return { played, missing, report: data, error: readError ?? error };
}

/** Las jugadas que se proponen para un hueco. */
export function useProposals(gap: Gap, played: Played) {
    const engine = useAtomValue(engineAtom);
    const token = useLichessToken();
    const database = useAtomValue(referenceDbAtom) ?? null;
    const { data, error } = useSWRImmutable(
        engine
            ? ["coach-proposals", gap.position, played.setups, engine.path, token, database]
            : null,
        async () => {
            // Sin maestros quedan las otras dos propuestas.
            const masters = await loadOpening({
                fen: gap.fen,
                source: "masters",
                ratings: [],
                speed: "slow",
                token,
                database,
            }).catch(() => null);
            return {
                moves: await propose({
                    gap,
                    masters: masters?.moves ?? [],
                    played,
                    engine: engine!,
                }),
                hasMasters: (masters?.moves.length ?? 0) > 0,
            };
        },
        { shouldRetryOnError: false },
    );
    return { proposals: data, error: error as Error | undefined, hasEngine: engine !== undefined };
}

function useLichessToken() {
    // Cualquier sesión sirve para descargar: las estadísticas no son de nadie.
    return useAtomValue(sessionsAtom).find((s) => s.lichess?.accessToken)?.lichess?.accessToken;
}
