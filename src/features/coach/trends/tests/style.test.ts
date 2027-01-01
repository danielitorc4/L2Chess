import { expect, test, vi } from "vitest";
import type { NormalizedGame } from "@/bindings";
import type { GameReview, Side } from "../../contract";
import { toReview } from "../../games/pgn";
import { findStyle, gameStyle } from "../style";
import { byTime, equally, type TrendGame } from "../trends";
import { game, moves, repeat, style } from "./games";

vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn(async () => {}) }));
vi.mock("@/state/atoms", async () => {
    const { atom } = await import("jotai");
    return {
        databaseConversionStateAtom: atom({}),
        enginesAtom: atom([]),
        sessionsAtom: atom([]),
    };
});
vi.mock("../../games/library", () => ({}));
vi.mock("@/bindings", () => ({ commands: {} }));

/** Blancas enrocan en la 4 y negras nunca; las damas se cambian en la 14. */
const played = {
    white: "Ana",
    black: "Berta",
    result: "1-0",
    time_control: "600",
    fen: "",
    moves:
        "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O d6 5. h3 h6 6. a3 a6 7. Nc3 Nf6 8. d3 Be6 9. Bxe6 fxe6 " +
        "10. Be3 Bxe3 11. fxe3 Qd7 12. Qd2 Qf7 13. Qf2 Qg6 14. Qg3 Qxg3 15. Rab1 { [%clk 0:05:00] } " +
        "Qxg2+ { [%clk 0:02:30] } 16. Kxg2 Kd7 17. b3 b6 18. b4 b5 19. Rba1 Ra7 20. Rf2 Rb7 21. Rb1 Ra7",
} as unknown as NormalizedGame;

function styleOf(player: Side, verdicts: Record<number, object> = {}) {
    const replayed = toReview(played, player);
    const review = {
        player,
        moves: replayed.review.moves.map((move, ply) => ({
            ply,
            move,
            highlight: ply === 0 ? "great" : null,
            verdict: { grade: "best", winChanceBest: 50, winChancePlayed: 50, ...verdicts[ply] },
        })),
    } as unknown as GameReview;
    return gameStyle(played, review, replayed, () => "opening");
}

test("reads both sides of a game", () => {
    // El error de las blancas en la 0, y el de las negras cuando ya estaban perdidas.
    const white = styleOf("white", {
        0: { grade: "mistake" },
        1: { grade: "blunder", winChanceBest: 5 },
        2: { winChancePlayed: 80 },
    });
    expect(white).toMatchObject({
        firstMove: { against: null, san: "e4" },
        queensOff: true,
        own: {
            castled: true,
            short: true,
            clock: 0.5,
            errors: { opening: { hits: 1, of: 21 } },
            winning: true,
            won: true,
            highlights: 1,
        },
        rival: {
            castled: false,
            short: null,
            clock: 0.25,
            errors: { opening: { hits: 0, of: 20 } },
            winning: false,
            won: false,
            highlights: 0,
        },
    });
    const black = styleOf("black");
    expect(black.firstMove).toEqual({ against: "e4", san: "e5" });
    expect(black.own).toMatchObject({ castled: false, won: false });
    expect(black.rival).toMatchObject({ castled: true, won: true });
});

const sided = (count: number, make: (i: number) => TrendGame["style"], weight = 1) =>
    repeat(count, (i) => game(moves(1), { style: make(i), weight }));

test("says nothing about what does not have 20 games yet", () => {
    const games = [
        ...sided(19, () => style({ castled: true, clock: 0.5 }, { castled: false, clock: 0.9 })),
        ...sided(30, () => style({ clock: 0.5 }, { clock: 0.9 }), 0.1),
    ];
    expect(findStyle(games, equally)).toMatchObject({ castling: null, shortCastling: null });
    expect(findStyle(games, equally).clock).toMatchObject({ clear: "less" });
    expect(findStyle(games, byTime)).toMatchObject({ castling: null, clock: { clear: "less" } });
    expect(findStyle(games.slice(0, 19), equally)).toMatchObject({ clock: null, errors: [] });
});

test("calls something better or worse only when the difference is clear", () => {
    const castling = (own: number, rival: number) =>
        findStyle(
            sided(40, (i) => style({ castled: i < own }, { castled: i % 40 >= 40 - rival })),
            equally,
        ).castling;
    expect(castling(36, 10)).toEqual({ own: 0.9, rival: 0.25, clear: "more" });
    expect(castling(10, 36)).toMatchObject({ clear: "less" });
    expect(castling(22, 20)).toMatchObject({ clear: null });
});

test("fewer mistakes than the opponents has to beat the shallower analysis of their moves", () => {
    const opening = (own: number, rival: number) =>
        findStyle(
            sided(200, () => {
                const errors = (hits: number) => ({
                    errors: { ...style().own.errors, opening: { hits, of: 100 } },
                });
                return style(errors(own), errors(rival));
            }),
            equally,
        ).errors[0].comparison.clear;
    expect(opening(10, 10.5)).toBeNull();
    expect(opening(8, 10)).toBe("less");
    expect(opening(10.5, 10)).toBe("more");
});

test("a first move is a habit from half of the games on", () => {
    const first = (san: string, against: string | null) =>
        style({}, {}, { firstMove: { against, san } });
    const games = [
        ...sided(20, (i) => first(i < 15 ? "e4" : "d4", null)),
        ...sided(21, (i) => first(["c5", "e5", "e6"][i % 3], "e4")),
        ...sided(19, () => first("d5", "d4")),
    ];
    expect(findStyle(games, equally).firstMoves).toEqual([
        { against: null, san: "e4", share: 0.75 },
    ]);
});
