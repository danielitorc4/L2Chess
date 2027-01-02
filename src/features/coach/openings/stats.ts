import { useAtomValue } from "jotai";
import { atomWithStorage } from "jotai/utils";
import useSWR from "swr";
import { commands } from "@/bindings";
import { referenceDbAtom, sessionsAtom } from "@/state/atoms";
import { searchPosition } from "@/utils/db";
import { getLichessGames, getMasterGames } from "@/utils/lichess/api";
import type { LichessGameSpeed, LichessRating } from "@/utils/lichess/explorer";
import type { Session } from "@/utils/session";
import type { Level, OpeningMove } from "../contract";
import { coachLevelAtom } from "../explain";
import { activeProfileAtom } from "../profiles";

export type OpeningSource = "players" | "masters" | "local";

/** Cada grupo de Lichess llega hasta donde empieza el siguiente. */
const RATINGS: LichessRating[] = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];

const RATING_GROUPS = {
    all: RATINGS,
    beginner: [0, 1000],
    intermediate: [1200, 1400, 1600],
    advanced: [1800, 2000],
    expert: [2200, 2500],
} satisfies Record<string, LichessRating[]>;
export type RatingGroup = "own" | keyof typeof RATING_GROUPS;

const SPEED_GROUPS = {
    slow: ["rapid", "classical"],
    blitz: ["blitz"],
    bullet: ["ultraBullet", "bullet"],
    correspondence: ["correspondence"],
    all: ["ultraBullet", "bullet", "blitz", "rapid", "classical", "correspondence"],
} satisfies Record<string, LichessGameSpeed[]>;
export type SpeedGroup = keyof typeof SPEED_GROUPS;

export const SPEEDS = Object.keys(SPEED_GROUPS) as SpeedGroup[];
export const LEVELS = ["own", ...Object.keys(RATING_GROUPS)] as RatingGroup[];

export const openingFiltersAtom = atomWithStorage<{
    source: OpeningSource;
    level: RatingGroup;
    speed: SpeedGroup;
}>("coach-opening-filters", { source: "players", level: "own", speed: "slow" }, undefined, {
    getOnInit: true,
});

/** Desde esta puntuación, una partida de la base local cuenta como de maestros. */
const MASTER_ELO = 2400;
const MAX_ELO = 4000;
/** Los grupos que quedan a esta distancia de la puntuación también son «mi nivel». */
const NEARBY = 100;
/** Pasado este tiempo se vuelve a descargar: las proporciones cambian despacio. */
const FRESH_MS = 30 * 24 * 60 * 60 * 1000;
/** Con menos, los porcentajes no contarían las jugadas raras. */
const MOVES = 30;

/** Los grupos de Lichess que corresponden al usuario: por su puntuación allí o, sin ella, por el nivel elegido en Explicar. */
export function ownRatings(sessions: Session[], level: Level): LichessRating[] {
    const perfs = sessions.find((s) => s.lichess?.account.perfs)?.lichess?.account.perfs;
    const settled = [perfs?.rapid, perfs?.classical, perfs?.blitz].find(
        (perf) => perf && perf.games > 0 && !perf.prov,
    );
    if (!settled) return level === "advanced" ? [1800, 2000, 2200, 2500] : RATING_GROUPS[level];
    return RATINGS.filter(
        (from, i) =>
            from <= settled.rating + NEARBY &&
            settled.rating - NEARBY < (RATINGS[i + 1] ?? Number.POSITIVE_INFINITY),
    );
}

/** Puntuación mínima y máxima, incluidas. Sin máxima, el último grupo no tiene techo. */
export function ratingRange(ratings: LichessRating[]): { from: number; to: number | null } {
    const next = RATINGS[RATINGS.indexOf(Math.max(...ratings) as LichessRating) + 1];
    return { from: Math.min(...ratings), to: next ? next - 1 : null };
}

export function useRatings(group: RatingGroup): LichessRating[] {
    const sessions = useAtomValue(activeProfileAtom)?.sessions ?? [];
    const level = useAtomValue(coachLevelAtom);
    return group === "own" ? ownRatings(sessions, level) : RATING_GROUPS[group];
}

/** La posición sin contadores: por cualquier orden de jugadas es la misma. */
export const positionKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

type Question = {
    fen: string;
    source: OpeningSource;
    ratings: LichessRating[];
    speed: SpeedGroup;
    token: string | undefined;
    database: string | null;
};

export type OpeningStats = {
    moves: OpeningMove[];
    /** Cuándo se descargó de Lichess. Nulo si sale de la base local. */
    fetchedAt: string | null;
    /** Por qué no es lo que se ha pedido, o no está al día. */
    problem: "session" | "connection" | null;
};

export async function loadOpening(question: Question): Promise<OpeningStats> {
    const { source, token, database } = question;
    if (source === "local") {
        return { moves: await searchLocal(question), fetchedAt: null, problem: null };
    }
    const query = [
        source,
        source === "players" ? `${question.ratings}|${SPEED_GROUPS[question.speed]}` : "",
        positionKey(question.fen),
    ].join("|");
    // Sin `coach.db` se sigue pudiendo consultar: solo se pierde la copia.
    const answer = await commands.storedOpening(query);
    const stored = answer.status === "ok" ? answer.data : null;
    if (stored && Date.now() - Date.parse(stored.fetchedAt) < FRESH_MS) {
        return { ...stored, problem: null };
    }

    let problem: "session" | "connection" = "session";
    if (token) {
        try {
            const moves = await download(question, token);
            await commands.saveOpening(query, moves);
            return { moves, fetchedAt: new Date().toISOString(), problem: null };
        } catch (error) {
            // Con la sesión caducada, Lichess responde 401.
            if (!String(error).includes("401")) problem = "connection";
        }
    }
    if (stored) return { ...stored, problem };
    return { moves: database ? await searchLocal(question) : [], fetchedAt: null, problem };
}

async function download(
    { fen, source, ratings, speed }: Question,
    token: string,
): Promise<OpeningMove[]> {
    const limits = { moves: MOVES, topGames: 0 };
    const { moves } =
        source === "masters"
            ? await getMasterGames(fen, limits, token)
            : await getLichessGames(
                  fen,
                  {
                      ...limits,
                      variant: "standard",
                      recentGames: 0,
                      ratings,
                      speeds: SPEED_GROUPS[speed],
                      color: "white",
                  },
                  token,
              );
    return moves.map(({ san, white, draws, black }) => ({ san, white, draws, black }));
}

/** La base local no distingue ritmos. Los maestros se reconocen por su puntuación. */
async function searchLocal({ fen, source, ratings, database }: Question): Promise<OpeningMove[]> {
    if (!database) return [];
    const { from, to } =
        source === "masters" ? { from: MASTER_ELO, to: null } : ratingRange(ratings);
    const range: [number, number] = [from, to ?? MAX_ELO];
    // Sin filtro entran también las partidas que no anotan la puntuación.
    const filter =
        source !== "masters" && ratings.length === RATINGS.length
            ? {}
            : { range1: range, range2: range };
    const [found] = await searchPosition(
        { path: database, position: { fen, type_: "exact" }, ...filter },
        "coach-opening",
    );
    return found
        .filter(({ move }) => move !== "*")
        .sort((a, b) => b.total - a.total)
        .map(({ move, white, draw, black }) => ({ san: move, white, draws: draw, black }));
}

export function useOpeningStats(fen: string) {
    const { source, level, speed } = useAtomValue(openingFiltersAtom);
    const ratings = useRatings(level);
    // Cualquier sesión sirve para descargar: las estadísticas no son de nadie.
    const token = useAtomValue(sessionsAtom).find((s) => s.lichess?.accessToken)?.lichess
        ?.accessToken;
    const database = useAtomValue(referenceDbAtom) ?? null;
    return useSWR<OpeningStats, Error>(
        ["opening-stats", positionKey(fen), source, ratings, speed, token, database],
        () => loadOpening({ fen, source, ratings, speed, token, database }),
        { revalidateOnFocus: false, shouldRetryOnError: false },
    );
}
