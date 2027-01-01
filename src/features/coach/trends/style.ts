import { parseUci } from "chessops";
import { makeSan } from "chessops/san";
import type { NormalizedGame } from "@/bindings";
import { positionFromFen } from "@/utils/chessops";
import type { GamePhase, GameReview } from "../contract";
import { initialClock, isErrorGrade, WINNING } from "../games/notes";
import type { toReview } from "../games/pgn";
import { add, AT_STAKE, CLEAR, missingGames, PHASES, type TrendGame, type Weigh } from "./trends";

/** Jugada en la que se mira el enroque y el reloj. */
export const EARLY_MOVE = 15;
/** Jugada en la que se mira si siguen las damas. */
export const QUEENS_MOVE = 20;
/** Una jugada que sale menos veces no es la costumbre. */
const HABIT = 0.5;

/**
 * Parte de los errores del rival que no lo serían con más análisis. Las jugadas
 * dudosas del usuario se analizan a fondo y las del rival no. Medido en 24 partidas
 * de 10 minutos: de 141 errores rápidos quedaron 130.
 */
const RIVAL_EXCESS = 0.1;

type Tally = { hits: number; of: number };

/** Lo mismo para los dos bandos: el rival es la referencia de lo que es normal. */
type SideStyle = {
    /** Enrocado en la jugada `EARLY_MOVE`. Nulo si la partida no llegó. */
    castled: boolean | null;
    short: boolean | null;
    /** Parte del tiempo inicial que le quedaba en esa jugada. */
    clock: number | null;
    /** Errores en las jugadas en las que aún podía fallar. */
    errors: Record<GamePhase, Tally>;
    /** Probabilidad de ganar al acabar la apertura, de 0 a 1. */
    afterOpening: number | null;
    /** Tuvo ventaja clara tras alguna de sus jugadas. */
    winning: boolean;
    won: boolean;
    /** Jugadas geniales y brillantes. */
    highlights: number;
};

export type GameStyle = {
    own: SideStyle;
    rival: SideStyle;
    /** Su primera jugada: la que elige con blancas, o lo que responde a `against`. */
    firstMove: { against: string | null; san: string } | null;
    /** Nulo si la partida no llegó a la jugada `QUEENS_MOVE`. */
    queensOff: boolean | null;
    endgame: boolean;
};

export function gameStyle(
    game: NormalizedGame,
    { player, moves }: GameReview,
    { review, fens }: ReturnType<typeof toReview>,
    phaseOf: (ply: number) => GamePhase,
): GameStyle {
    const start = fens[0].split(" ")[1] === "b" ? 1 : 0;
    const initial = initialClock(game.time_control);
    const { middlegamePly } = review;

    const sideStyle = (white: boolean): SideStyle => {
        const mine = (ply: number) => (ply + start) % 2 === (white ? 0 : 1);
        const own = moves.filter(({ ply }) => mine(ply));
        const castling = review.moves.findIndex(
            (uci, ply) => mine(ply) && isCastling(uci, fens[ply], white),
        );
        // La última de sus primeras `EARLY_MOVE` jugadas.
        const early = own[EARLY_MOVE - 1]?.ply;
        const clock = early === undefined ? null : (review.clocks[early] ?? null);
        const errors = (phase: GamePhase): Tally => {
            const alive = own.filter(
                ({ ply, verdict }) => verdict.winChanceBest >= AT_STAKE && phaseOf(ply) === phase,
            );
            return {
                hits: alive.filter(({ verdict }) => isErrorGrade(verdict.grade)).length,
                of: alive.length,
            };
        };
        const last = middlegamePly ? moves[middlegamePly - 1] : undefined;
        return {
            castled: early === undefined ? null : castling !== -1 && castling <= early,
            short: castling === -1 ? null : review.moves[castling][2] > "e",
            clock: clock === null || initial === null ? null : clock / initial,
            errors: {
                opening: errors("opening"),
                middlegame: errors("middlegame"),
                endgame: errors("endgame"),
            },
            afterOpening: last
                ? (mine(last.ply)
                      ? last.verdict.winChancePlayed
                      : 100 - last.verdict.winChancePlayed) / 100
                : null,
            winning: own.some(({ verdict }) => verdict.winChancePlayed >= WINNING),
            won: game.result === (white ? "1-0" : "0-1"),
            highlights: own.filter(({ highlight }) => highlight !== null).length,
        };
    };

    const queens = fens[2 * QUEENS_MOVE]?.split(" ")[0];
    return {
        own: sideStyle(player === "white"),
        rival: sideStyle(player !== "white"),
        firstMove: review.initialFen ? null : firstMove(review.moves, fens, player === "white"),
        queensOff: queens === undefined ? null : !/q/i.test(queens),
        endgame: review.endgamePly !== null,
    };
}

/** Con derecho a enrocar, el rey sigue en e1 o e8: lo que sale de ahí a dos columnas es un enroque. */
function isCastling(uci: string, fen: string, white: boolean): boolean {
    const rights = fen.split(" ")[2];
    return (
        uci.startsWith(white ? "e1" : "e8") &&
        "abcgh".includes(uci[2]) &&
        (white ? /[KQ]/ : /[kq]/).test(rights)
    );
}

function firstMove(moves: string[], fens: string[], white: boolean): GameStyle["firstMove"] {
    const san = (ply: number) => {
        const [position] = positionFromFen(fens[ply]);
        const move = parseUci(moves[ply] ?? "");
        return position && move ? makeSan(position, move) : null;
    };
    const own = san(white ? 0 : 1);
    return own ? { against: white ? null : san(0), san: own } : null;
}

export type Comparison = {
    own: number;
    rival: number;
    /** Solo si la diferencia es clara. */
    clear: "more" | "less" | null;
};

export type Style = {
    /** Jugadas a las que recurre al menos la mitad de las veces. */
    firstMoves: { against: string | null; san: string; share: number }[];
    castling: Comparison | null;
    /** Parte de sus enroques que son cortos. */
    shortCastling: number | null;
    clock: Comparison | null;
    queensOff: number | null;
    endgames: number | null;
    errors: { phase: GamePhase; comparison: Comparison }[];
    /** Partidas ganadas de las que tuvo ventaja clara. */
    conversion: Comparison | null;
    afterOpening: Comparison | null;
    highlights: { own: number; rival: number };
};

/** Cada dato es nulo, o no sale, si aún no hay partidas para darlo. */
export function findStyle(games: TrendGame[], weigh: Weigh): Style {
    const versus = (value: (side: SideStyle) => Tally | null, rivalExcess = 0) =>
        compare(
            games.map((game) => ({
                weight: weigh(game),
                own: value(game.style.own) ?? NOTHING,
                rival: value(game.style.rival) ?? NOTHING,
            })),
            rivalExcess,
        );
    const share = (value: (style: GameStyle) => boolean | null) => {
        const known = games.filter(({ style }) => value(style) !== null);
        if (missingGames(known.map(weigh)) > 0) return null;
        return add(known.filter(({ style }) => value(style)).map(weigh)) / add(known.map(weigh));
    };
    const highlights = (side: "own" | "rival") =>
        add(games.map(({ style }) => style[side].highlights));
    return {
        firstMoves: firstMoves(games, weigh),
        castling: versus(({ castled }) => once(castled)),
        shortCastling: share(({ own }) => own.short),
        clock: versus(({ clock }) => once(clock)),
        queensOff: share(({ queensOff }) => queensOff),
        endgames: share(({ endgame }) => endgame),
        errors: PHASES.flatMap((phase) => {
            const comparison = versus(({ errors }) => errors[phase], RIVAL_EXCESS);
            return comparison ? [{ phase, comparison }] : [];
        }),
        conversion: versus(({ winning, won }) => (winning ? once(won) : null)),
        afterOpening: versus(({ afterOpening }) => once(afterOpening)),
        highlights: { own: highlights("own"), rival: highlights("rival") },
    };
}

const NOTHING: Tally = { hits: 0, of: 0 };
const once = (value: number | boolean | null): Tally | null =>
    value === null ? null : { hits: Number(value), of: 1 };

function firstMoves(games: TrendGame[], weigh: Weigh): Style["firstMoves"] {
    const known = games.flatMap((game) =>
        game.style.firstMove ? [{ ...game.style.firstMove, weight: weigh(game) }] : [],
    );
    return [null, "e4", "d4"].flatMap((against) => {
        const played = known.filter((move) => move.against === against);
        const weights = played.map(({ weight }) => weight);
        if (missingGames(weights) > 0) return [];
        const share = (san: string) =>
            add(played.filter((move) => move.san === san).map(({ weight }) => weight)) /
            add(weights);
        const [habit] = [...new Set(played.map(({ san }) => san))]
            .map((san) => ({ against, san, share: share(san) }))
            .sort((a, b) => b.share - a.share);
        return habit.share >= HABIT ? [habit] : [];
    });
}

type Row = { weight: number; own: Tally; rival: Tally };

/**
 * Compara al usuario con sus rivales en las mismas partidas. La varianza se mide
 * sobre la diferencia de cada partida, porque una partida loca lo es para los dos.
 * Para salir mejor parado, el usuario tiene que superar también `rivalExcess`.
 */
function compare(rows: Row[], rivalExcess: number): Comparison | null {
    const counted = rows.filter(({ own, rival }) => own.of + rival.of > 0);
    const side = (pick: "own" | "rival") => {
        const weights = counted.filter((row) => row[pick].of > 0).map(({ weight }) => weight);
        const total = add(counted.map((row) => row.weight * row[pick].of));
        return {
            missing: missingGames(weights),
            total,
            rate: add(counted.map((row) => row.weight * row[pick].hits)) / total,
        };
    };
    const own = side("own");
    const rival = side("rival");
    if (own.missing > 0 || rival.missing > 0) return null;
    const residual = ({ hits, of }: Tally, { rate, total }: typeof own) =>
        (hits - rate * of) / total;
    const count = counted.length;
    const variance =
        (add(
            counted.map(
                (row) => (row.weight * (residual(row.own, own) - residual(row.rival, rival))) ** 2,
            ),
        ) *
            count) /
        (count - 1);
    const difference = own.rate - rival.rate;
    const margin = CLEAR * Math.sqrt(variance);
    return {
        own: own.rate,
        rival: rival.rate,
        clear:
            difference > margin
                ? "more"
                : -difference > margin + rivalExcess * rival.rate
                  ? "less"
                  : null,
    };
}
