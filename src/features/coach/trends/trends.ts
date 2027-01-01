import type { GamePhase, GameReview, Side } from "../contract";
import type { StoredGame } from "../games/library";
import { causeOf, initialClock, isError, LOW_CLOCK, type Motif, type Theme } from "../games/notes";
import { gameWeight, type Pace, PACES, paceOf } from "../games/pace";
import { toReview } from "../games/pgn";
import { type GameStyle, gameStyle } from "./style";

/** Con menos partidas, una tendencia sería ruido. */
export const MIN_GAMES = 20;
/** Por debajo, en probabilidad de ganar, ya no queda caída para llegar a un error. */
export const AT_STAKE = 10;
/** Errores típicos de diferencia para darla por clara. Alto porque se comparan muchos grupos. */
export const CLEAR = 2.5;

export const PHASES: GamePhase[] = ["opening", "middlegame", "endgame"];
/** Parte del tiempo inicial que quedaba: más de la mitad, hasta el 10 % o menos. */
const CLOCKS = ["plenty", "some", "low"] as const;
export type ClockLeft = (typeof CLOCKS)[number];

/** Con menos errores de una clase, no se puede hablar de que se repita. */
export const MIN_ERRORS = 5;
const MAX_MOTIFS = 3;

const THEMES: Theme[] = [
    "allowedMate",
    "missedMate",
    "allowedTactic",
    "missedTactic",
    "positional",
    "unclear",
];

export type OwnMove = {
    ply: number;
    phase: GamePhase;
    clock: ClockLeft | null;
    error: Theme | null;
    /** La táctica del error, si la hubo. */
    motif: Motif | null;
};

/** Lo que hace falta de una partida analizada, sin las líneas ni los hechos. */
export type TrendGame = {
    /** La de la partida, para volver a sus errores. */
    key: string;
    pace: Pace;
    /** Lo que cuenta, según su tiempo: una de 10 minutos vale 1. */
    weight: number;
    /** Apertura sin la variante, para que se junten partidas suficientes. */
    opening: string | null;
    side: Side;
    /** Jugadas del usuario en las que aún se podía fallar. */
    moves: OwnMove[];
    style: GameStyle;
};

export function trendGame(stored: StoredGame, review: GameReview): TrendGame {
    const { game } = stored;
    const replayed = toReview(game, review.player);
    const { initialFen, clocks, middlegamePly, endgamePly } = replayed.review;
    const starts = initialFen?.split(" ")[1] === "b" ? "black" : "white";
    const firstOwnPly = starts === review.player ? 0 : 1;
    const initial = initialClock(game.time_control);
    const errors = new Map(
        review.mistakes.filter(isError).map((mistake) => [mistake.ply, causeOf(mistake, review)]),
    );

    const phaseOf = (ply: number): GamePhase => {
        const reached = (start: number | null) => start !== null && ply >= start;
        if (reached(endgamePly)) return "endgame";
        return reached(middlegamePly) ? "middlegame" : "opening";
    };

    const moves = review.moves
        .filter(({ ply, verdict }) => ply % 2 === firstOwnPly && verdict.winChanceBest >= AT_STAKE)
        .map(({ ply }): OwnMove => {
            const left = clocks[ply] ?? null;
            return {
                ply,
                phase: phaseOf(ply),
                clock: left === null || initial === null ? null : clockLeft(left / initial),
                error: errors.get(ply)?.theme ?? null,
                motif: errors.get(ply)?.motif ?? null,
            };
        });
    return {
        key: review.key,
        pace: paceOf(stored),
        weight: gameWeight(game.time_control),
        opening: review.opening?.split(/[:,]/)[0] ?? null,
        side: review.player,
        moves,
        style: gameStyle(game, review, replayed, phaseOf),
    };
}

function clockLeft(share: number): ClockLeft {
    if (share < LOW_CLOCK) return "low";
    return share < 0.5 ? "some" : "plenty";
}

export type Group<K> = {
    key: K;
    /** Partidas con alguna jugada en el grupo. */
    games: number;
    moves: number;
    errors: number;
    /** Errores cada 100 jugadas. Nulo si faltan partidas. */
    rate: number | null;
    /** Partidas que faltan. Con pesos, de las de 10 minutos. */
    missing: number;
    /** Los del resto, si en este grupo falla claramente más. */
    worseThan: number | null;
};

export type OpeningKey = { name: string; side: Side };

export type Trends = {
    games: number;
    /** Lo mismo que `Group.missing`, para todo el panel. */
    missing: number;
    phases: Group<GamePhase>[];
    clocks: Group<ClockLeft>[];
    /** Solo las que tienen partidas suficientes, de más a menos errores. */
    openings: Group<OpeningKey>[];
    /** Partidas de las demás aperturas. */
    otherOpenings: number;
    /** De más a menos frecuente. Vacío si faltan partidas. */
    themes: { theme: Theme; errors: number; share: number }[];
    /** Las tácticas que más se repiten en sus errores. Vacío si faltan partidas. */
    motifs: { motif: Motif; errors: number; allowed: number }[];
};

/** Lo que cuenta cada partida. */
export type Weigh = (game: TrendGame) => number;

/** Para juntar ritmos sin que manden los más cortos. */
export const byTime: Weigh = ({ weight }) => weight;

export const equally: Weigh = () => 1;

/** `weigh` también decide cuántas partidas hacen falta y qué destaca. */
export function trends(games: TrendGame[], weigh: Weigh = equally): Trends {
    const missing = missingGames(games.map(weigh));
    const id = ({ opening, side }: TrendGame) => `${side}|${opening}`;
    const firsts = new Map(games.filter((game) => game.opening).map((game) => [id(game), game]));
    const openings = [...firsts.values()]
        .map((first) =>
            group(
                { name: first.opening!, side: first.side },
                games.filter((game) => game.opening !== null),
                (_, game) => id(game) === id(first),
                weigh,
            ),
        )
        .filter(({ rate }) => rate !== null)
        .sort((a, b) => b.rate! - a.rate!);
    return {
        games: games.length,
        missing,
        phases: PHASES.map((phase) => group(phase, games, (move) => move.phase === phase, weigh)),
        clocks: games.some(({ moves }) => moves.some(({ clock }) => clock !== null))
            ? CLOCKS.map((clock) =>
                  group(clock, timed(games), (move) => move.clock === clock, weigh),
              )
            : [],
        openings,
        otherOpenings: games.length - openings.reduce((total, { games }) => total + games, 0),
        themes: missing === 0 ? themes(games, weigh) : [],
        motifs: missing === 0 ? motifs(games, weigh) : [],
    };
}

/** Los ritmos que ha jugado. No se señala el peor: con menos tiempo es normal fallar más. */
export function paces(games: TrendGame[]): Group<Pace>[] {
    return PACES.filter((pace) => games.some((game) => game.pace === pace)).map((pace) => ({
        ...group(pace, games, (_, game) => game.pace === pace, equally),
        worseThan: null,
    }));
}

export const add = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Parte del peso que sale de partidas de menos de 10 minutos, de 0 a 1. */
export function shortShare(games: TrendGame[]): number {
    // Las de correspondencia también pesan menos de 1, pero no por cortas.
    const short = games.filter(({ weight, pace }) => weight < 1 && pace !== "correspondence");
    return add(short.map(byTime)) / add(games.map(byTime));
}

export function averageWeight(games: TrendGame[]): number {
    return add(games.map(byTime)) / games.length;
}

/** Partidas de 10 minutos a las que equivalen. */
export function equivalentGames(weights: number[]): number {
    // El margen evita que la suma de decimales pida una partida de más.
    return Math.floor(add(weights) + 1e-6);
}

export function missingGames(weights: number[]): number {
    return Math.max(0, MIN_GAMES - equivalentGames(weights));
}

/** Las jugadas sin reloj no dicen nada del tiempo: tampoco cuentan en el resto. */
function timed(games: TrendGame[]): TrendGame[] {
    return games.map((game) => ({
        ...game,
        moves: game.moves.filter(({ clock }) => clock !== null),
    }));
}

function themes(games: TrendGame[], weigh: Weigh): Trends["themes"] {
    const errors = games.flatMap((game) =>
        game.moves.flatMap(({ error }) => (error ? [{ theme: error, weight: weigh(game) }] : [])),
    );
    const weight = (list: typeof errors) => list.reduce((total, error) => total + error.weight, 0);
    return THEMES.map((theme) => {
        const own = errors.filter((error) => error.theme === theme);
        return { theme, errors: own.length, share: weight(own) / weight(errors) };
    })
        .filter((theme) => theme.errors > 0)
        .sort((a, b) => b.share - a.share);
}

/** `materialChange` no dice con qué táctica se perdió: no hay nada concreto que practicar. */
function motifs(games: TrendGame[], weigh: Weigh): Trends["motifs"] {
    const errors = games.flatMap((game) =>
        game.moves.flatMap(({ error, motif }) =>
            motif && motif !== "materialChange" ? [{ error, motif, weight: weigh(game) }] : [],
        ),
    );
    return [...new Set(errors.map(({ motif }) => motif))]
        .map((motif) => {
            const own = errors.filter((error) => error.motif === motif);
            return {
                motif,
                errors: own.length,
                allowed: own.filter(
                    ({ error }) => error === "allowedTactic" || error === "allowedMate",
                ).length,
                weight: add(own.map(({ weight }) => weight)),
            };
        })
        .filter(({ errors }) => errors >= MIN_ERRORS)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, MAX_MOTIFS)
        .map(({ motif, errors, allowed }) => ({ motif, errors, allowed }));
}

export type Belongs = (move: OwnMove, game: TrendGame) => boolean;

function group<K>(key: K, games: TrendGame[], belongs: Belongs, weigh: Weigh): Group<K> {
    const inside = sample(games, belongs, weigh);
    const rest = sample(games, (move, game) => !belongs(move, game), weigh);
    const enough = inside.missing === 0;
    const clear =
        enough &&
        rest.missing === 0 &&
        inside.rate - rest.rate > CLEAR * Math.sqrt(inside.variance + rest.variance);
    return {
        key,
        games: inside.games,
        moves: inside.moves,
        errors: inside.errors,
        missing: inside.missing,
        rate: enough ? inside.rate : null,
        worseThan: clear ? rest.rate : null,
    };
}

/**
 * Errores cada 100 jugadas y la varianza de ese dato. Se mide entre partidas, no
 * entre jugadas, porque los errores de una misma partida suelen venir juntos.
 */
function sample(games: TrendGame[], belongs: Belongs, weigh: Weigh) {
    const tallies = games
        .map((game) => {
            const moves = game.moves.filter((move) => belongs(move, game));
            const errors = moves.filter(({ error }) => error).length;
            return { moves: moves.length, errors, weight: weigh(game) };
        })
        .filter(({ moves }) => moves > 0);
    const sum = (value: (tally: (typeof tallies)[number]) => number) =>
        tallies.reduce((total, tally) => total + value(tally), 0);
    const count = tallies.length;
    const weighted = sum(({ weight, moves }) => weight * moves);
    const rate = count > 0 ? (100 * sum(({ weight, errors }) => weight * errors)) / weighted : 0;
    const squares = sum(
        ({ weight, errors, moves }) => (weight * (100 * errors - rate * moves)) ** 2,
    );
    return {
        games: count,
        moves: sum(({ moves }) => moves),
        errors: sum(({ errors }) => errors),
        missing: missingGames(tallies.map(({ weight }) => weight)),
        rate,
        variance: count > 1 ? (squares / weighted ** 2) * (count / (count - 1)) : 0,
    };
}
