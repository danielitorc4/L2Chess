import { getTimeControl } from "@/utils/timeControl";
import type { GamePhase, GameReview, Side } from "../contract";
import type { StoredGame } from "../games/library";
import { initialClock, isError, LOW_CLOCK, type Theme, themeOf } from "../games/notes";
import { toReview } from "../games/pgn";

/** Con menos partidas, una tendencia sería ruido. */
export const MIN_GAMES = 20;
/** Por debajo, en probabilidad de ganar, ya no queda caída para llegar a un error. */
const AT_STAKE = 10;
/** Errores típicos de diferencia para darla por clara. Alto porque se comparan muchos grupos. */
const CLEAR = 2.5;

export const PACES = ["bullet", "blitz", "rapid", "classical", "correspondence"] as const;
export type Pace = (typeof PACES)[number] | "unknown";

const PHASES: GamePhase[] = ["opening", "middlegame", "endgame"];
/** Parte del tiempo inicial que quedaba: más de la mitad, hasta el 10 % o menos. */
const CLOCKS = ["plenty", "some", "low"] as const;
export type ClockLeft = (typeof CLOCKS)[number];

const THEMES: Theme[] = [
    "allowedMate",
    "missedMate",
    "allowedTactic",
    "missedTactic",
    "positional",
    "unclear",
];

type OwnMove = { phase: GamePhase; clock: ClockLeft | null; error: Theme | null };

/** Lo que hace falta de una partida analizada, sin las líneas ni los hechos. */
export type TrendGame = {
    pace: Pace;
    /** Apertura sin la variante, para que se junten partidas suficientes. */
    opening: string | null;
    side: Side;
    /** Jugadas del usuario en las que aún se podía fallar. */
    moves: OwnMove[];
};

export function trendGame({ game, source }: StoredGame, review: GameReview): TrendGame {
    const { initialFen, clocks, middlegamePly, endgamePly } = toReview(game, review.player).review;
    const starts = initialFen?.split(" ")[1] === "b" ? "black" : "white";
    const firstOwnPly = starts === review.player ? 0 : 1;
    const initial = initialClock(game.time_control);
    const errors = new Map(
        review.mistakes.filter(isError).map((mistake) => [mistake.ply, themeOf(mistake, review)]),
    );

    const moves = review.moves
        .filter(({ ply, verdict }) => ply % 2 === firstOwnPly && verdict.winChanceBest >= AT_STAKE)
        .map(({ ply }): OwnMove => {
            const reached = (start: number | null) => start !== null && ply >= start;
            const left = clocks[ply] ?? null;
            return {
                phase: reached(endgamePly)
                    ? "endgame"
                    : reached(middlegamePly)
                      ? "middlegame"
                      : "opening",
                clock: left === null || initial === null ? null : clockLeft(left / initial),
                error: errors.get(ply) ?? null,
            };
        });
    return {
        pace: paceOf(game.time_control, source),
        opening: review.opening?.split(/[:,]/)[0] ?? null,
        side: review.player,
        moves,
    };
}

function clockLeft(share: number): ClockLeft {
    if (share < LOW_CLOCK) return "low";
    return share < 0.5 ? "some" : "plenty";
}

/** Cada página clasifica a su manera: se respeta la de origen, que es la que ve el usuario. */
function paceOf(control: string | null | undefined, source: StoredGame["source"]): Pace {
    if (!control || !/^(-|1\/\d+|\d+(\+\d+)?)$/.test(control)) return "unknown";
    const pace = getTimeControl(source === "chesscom" ? "Chess.com" : null, control);
    if (pace === "daily") return "correspondence";
    return pace === "ultra_bullet" ? "bullet" : pace;
}

export type Group<K> = {
    key: K;
    /** Partidas con alguna jugada en el grupo. */
    games: number;
    moves: number;
    errors: number;
    /** Errores cada 100 jugadas. Nulo si faltan partidas. */
    rate: number | null;
    /** Los del resto, si en este grupo falla claramente más. */
    worseThan: number | null;
};

export type OpeningKey = { name: string; side: Side };

export type Trends = {
    games: number;
    phases: Group<GamePhase>[];
    clocks: Group<ClockLeft>[];
    /** Solo las que tienen partidas suficientes, de más a menos errores. */
    openings: Group<OpeningKey>[];
    /** Partidas de las demás aperturas. */
    otherOpenings: number;
    /** De más a menos frecuente. Vacío si faltan partidas. */
    themes: { theme: Theme; errors: number; share: number }[];
};

export function trends(games: TrendGame[]): Trends {
    const id = ({ opening, side }: TrendGame) => `${side}|${opening}`;
    const firsts = new Map(games.filter((game) => game.opening).map((game) => [id(game), game]));
    const openings = [...firsts.values()]
        .map((first) =>
            group(
                { name: first.opening!, side: first.side },
                games.filter((game) => game.opening !== null),
                (_, game) => id(game) === id(first),
            ),
        )
        .filter(({ rate }) => rate !== null)
        .sort((a, b) => b.rate! - a.rate!);
    return {
        games: games.length,
        phases: PHASES.map((phase) => group(phase, games, (move) => move.phase === phase)),
        clocks: games.some(({ moves }) => moves.some(({ clock }) => clock !== null))
            ? CLOCKS.map((clock) => group(clock, timed(games), (move) => move.clock === clock))
            : [],
        openings,
        otherOpenings: games.length - openings.reduce((total, { games }) => total + games, 0),
        themes: games.length >= MIN_GAMES ? themes(games) : [],
    };
}

/** Los ritmos que ha jugado, con todas las partidas. */
export function paces(games: TrendGame[]): Group<Pace>[] {
    return [...PACES, "unknown" as const]
        .filter((pace) => games.some((game) => game.pace === pace))
        .map((pace) => group(pace, games, (_, game) => game.pace === pace));
}

/** Las jugadas sin reloj no dicen nada del tiempo: tampoco cuentan en el resto. */
function timed(games: TrendGame[]): TrendGame[] {
    return games.map((game) => ({
        ...game,
        moves: game.moves.filter(({ clock }) => clock !== null),
    }));
}

function themes(games: TrendGame[]): Trends["themes"] {
    const errors = games.flatMap(({ moves }) => moves.flatMap(({ error }) => error ?? []));
    return THEMES.map((theme) => {
        const count = errors.filter((other) => other === theme).length;
        return { theme, errors: count, share: count / errors.length };
    })
        .filter((theme) => theme.errors > 0)
        .sort((a, b) => b.errors - a.errors);
}

function group<K>(
    key: K,
    games: TrendGame[],
    belongs: (move: OwnMove, game: TrendGame) => boolean,
): Group<K> {
    const inside = sample(games, belongs);
    const rest = sample(games, (move, game) => !belongs(move, game));
    const enough = inside.games >= MIN_GAMES;
    const clear =
        enough &&
        rest.games >= MIN_GAMES &&
        inside.rate - rest.rate > CLEAR * Math.sqrt(inside.variance + rest.variance);
    return {
        key,
        games: inside.games,
        moves: inside.moves,
        errors: inside.errors,
        rate: enough ? inside.rate : null,
        worseThan: clear ? rest.rate : null,
    };
}

/**
 * Errores cada 100 jugadas y la varianza de ese dato. Se mide entre partidas, no
 * entre jugadas, porque los errores de una misma partida suelen venir juntos.
 */
function sample(games: TrendGame[], belongs: (move: OwnMove, game: TrendGame) => boolean) {
    const tallies = games
        .map((game) => {
            const moves = game.moves.filter((move) => belongs(move, game));
            return { moves: moves.length, errors: moves.filter(({ error }) => error).length };
        })
        .filter(({ moves }) => moves > 0);
    const count = tallies.length;
    const moves = tallies.reduce((total, tally) => total + tally.moves, 0);
    const errors = tallies.reduce((total, tally) => total + tally.errors, 0);
    const rate = moves > 0 ? (100 * errors) / moves : 0;
    const squares = tallies.reduce(
        (total, tally) => total + (100 * tally.errors - rate * tally.moves) ** 2,
        0,
    );
    const variance = count > 1 ? (squares / moves ** 2) * (count / (count - 1)) : 0;
    return { games: count, moves, errors, rate, variance };
}
