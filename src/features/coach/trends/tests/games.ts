import type { OwnMove, TrendGame } from "../trends";

type SideStyle = TrendGame["style"]["own"];

export const side = (rest: Partial<SideStyle> = {}): SideStyle => ({
    castled: null,
    short: null,
    clock: null,
    errors: {
        opening: { hits: 0, of: 0 },
        middlegame: { hits: 0, of: 0 },
        endgame: { hits: 0, of: 0 },
    },
    afterOpening: null,
    winning: false,
    won: false,
    highlights: 0,
    ...rest,
});

export const style = (
    own: Partial<SideStyle> = {},
    rival: Partial<SideStyle> = {},
    rest: Partial<TrendGame["style"]> = {},
): TrendGame["style"] => ({
    own: side(own),
    rival: side(rival),
    firstMove: null,
    queensOff: null,
    endgame: false,
    ...rest,
});

export const moves = (count: number, move: Partial<OwnMove> = {}): OwnMove[] =>
    Array.from({ length: count }, () => ({
        ply: 0,
        phase: "opening",
        clock: null,
        error: null,
        motif: null,
        ...move,
    }));

export const game = (own: OwnMove[], rest: Partial<TrendGame> = {}): TrendGame => ({
    key: "game",
    pace: "blitz",
    weight: 1,
    opening: null,
    side: "white",
    moves: own,
    style: style(),
    ...rest,
});

export const repeat = (count: number, make: (index: number) => TrendGame) =>
    Array.from({ length: count }, (_, index) => make(index));
