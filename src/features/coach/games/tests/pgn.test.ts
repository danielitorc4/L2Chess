import { INITIAL_FEN } from "chessops/fen";
import { expect, test, vi } from "vitest";
import type { NormalizedGame } from "@/bindings";
import { gameKey, gamePgn, readGames, sideOf, toReview } from "../pgn";

vi.mock("@/bindings", () => ({ commands: {} }));

const LICHESS = `[Event "Rated blitz game"]
[Site "https://lichess.org/abcdefgh"]
[Date "2026.12.31"]
[White "Ana"]
[Black "Luis"]
[Result "1-0"]
[UTCDate "2026.12.31"]
[UTCTime "18:30:05"]

1. e4 { [%clk 0:03:00] } 1... e5 { [%clk 0:02:59.5] } 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O { [%clk 0:02:50] } 1-0
`;

/** La misma partida, tal como la devuelve la base de En Croissant. */
function stored(changes: Partial<NormalizedGame> = {}): NormalizedGame {
    return {
        id: 7,
        fen: INITIAL_FEN,
        event: "Rated blitz game",
        site: "https://lichess.org/abcdefgh",
        date: "2026.12.31",
        time: "18:30:05",
        white: "Ana",
        black: "Luis",
        result: "1-0",
        moves: "1.e4 {[%clk 0:03:00]} 1...e5 {[%clk 0:02:59.5]} 2.Nf3 Nc6 3.Bc4 Bc5 4.O-O {[%clk 0:02:50]}",
        ...changes,
    };
}

test("a downloaded game and its stored copy share the key", () => {
    const [game, second] = readGames(`${LICHESS}\n${LICHESS.replace("18:30:05", "18:40:00")}`);
    expect(game.key).toBe("ana|luis|2026.12.31 18:30:05");
    expect(game.key).toBe(gameKey(stored({ id: 99 })));
    expect(second.key).not.toBe(game.key);
});

test("without a time, the moves tell games apart", () => {
    const pgn = (date: string, moves: string) =>
        `[White "Ana"]\n[Black "Luis"]\n[Date "${date}"]\n\n${moves} *\n`;
    const key = (date: string, moves: string) => readGames(pgn(date, moves))[0].key;
    expect(key("2026.??.??", "1. e4 e5")).not.toBe(key("2026.??.??", "1. d4 d5"));
    expect(key("2026.??.??", "1. e4 e5")).toBe(
        gameKey(stored({ date: "2026.01.01", time: "00:00:00", moves: "1.e4 e5" })),
    );
    expect(key("????.??.??", "1. e4 e5")).toBe(
        gameKey(stored({ date: null, time: null, moves: "1.e4 e5" })),
    );
});

test("aborted games are not imported", () => {
    expect(readGames('[White "Ana"]\n[Black "Luis"]\n\n*\n')).toEqual([]);
});

test("prepares the moves, clocks and positions of a stored game", () => {
    const { review, fens } = toReview(stored(), "black");
    expect(review).toMatchObject({ player: "black", initialFen: null, middlegamePly: null });
    expect(review.moves.slice(0, 3)).toEqual(["e2e4", "e7e5", "g1f3"]);
    expect(review.clocks).toEqual([180, 179.5, null, null, null, null, 170]);
    expect(fens).toHaveLength(8);
    expect(toReview(stored({ moves: "1.e4 e5" }), "white").review.clocks).toEqual([]);
    // En las partidas por días el dato es el tiempo gastado.
    expect(toReview(stored({ time_control: "1/604800" }), "white").review.clocks).toEqual([]);
    expect(() => toReview(stored({ moves: "1.e4 e4" }), "white")).toThrow();
});

test("recognises the user by name, unless both or neither match", () => {
    expect(sideOf(stored(), ["LUIS"])).toBe("black");
    expect(sideOf(stored(), ["Eva"])).toBeNull();
    expect(sideOf(stored(), ["Ana", "Luis"])).toBeNull();
});

test("writes a PGN that can be read back", () => {
    const fen = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
    const pgn = gamePgn(stored({ fen, moves: "1.e4 Kd7" }));
    expect(pgn).toContain(`[FEN "${fen}"]`);
    expect(readGames(gamePgn(stored()))[0].pgn).toContain("O-O");
});
