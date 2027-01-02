import { expect, test, vi } from "vitest";
import { positionFromFen } from "@/utils/chessops";
import type { EngineLine, Side } from "../../../contract";
import type { ImportedGame } from "../../../games";
import { positionKey } from "../../stats";
import { facedReplies, fenAfter, findGaps, type Gap, type Reply } from "../gaps";
import { formatLine, formatMove } from "../line";
import { type Played, readPlayed, setupAfter } from "../played";
import { propose } from "../proposals";

const { evaluateMoves } = vi.hoisted(() => ({ evaluateMoves: vi.fn() }));
vi.mock("@/bindings", () => ({ commands: { evaluateMoves }, events: {} }));
vi.mock("@/state/atoms", () => ({}));
vi.mock("../../../games/library", () => ({}));
vi.mock("../../../explain", () => ({}));
vi.mock("../../../profiles", () => ({}));
vi.mock("@/utils/db", () => ({}));
vi.mock("@/utils/lichess/api", () => ({}));

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const after = (line: string) => line.split(" ").reduce((fen, san) => fenAfter(fen, san)!, START);

let id = 0;
function games(
    count: number,
    moves: string,
    {
        player = "white" as Side,
        control = "600",
        assisted = false,
        fen = null as string | null,
    } = {},
): ImportedGame[] {
    return Array.from({ length: count }, () => ({
        key: `g${id++}`,
        source: "chesscom",
        player,
        game: { moves, time_control: control, fen },
        review: assisted ? { type: "reviewed", summary: { assisted } } : { type: "pending" },
    })) as unknown as ImportedGame[];
}

const read = async (list: ImportedGame[], errors = new Map<string, Set<number>>()) =>
    (await readPlayed(list, errors)).white;

const gapsOf = (played: Played, rest: Partial<Parameters<typeof findGaps>[0]> = {}) =>
    findGaps({
        side: "white",
        depth: 2,
        played,
        chosen: new Map(),
        repliesTo: async (fen) => facedReplies(played, fen),
        ...rest,
    });

test("a reply with no settled answer is a gap, and the most frequent goes first", async () => {
    const played = await read([
        ...games(10, "1. e4 e5 2. Nf3 Nc6"),
        ...games(2, "1. e4 c5 2. Nf3"),
        ...games(1, "1. e4 c5 2. Nc3"),
        ...games(1, "1. e4 c5 2. d4"),
        // Cada vez una cosa distinta.
        ...games(1, "1. e4 e6 2. d4"),
        ...games(1, "1. e4 e6 2. Nf3"),
        ...games(1, "1. e4 d5 2. exd5"),
        ...games(1, "1. e4 d5 2. e5"),
        ...games(1, "1. e4 d5 2. Nc3"),
    ]);
    const { gaps, covered } = await gapsOf(played);
    expect(gaps.map(({ line, reach }) => [line.join(" "), reach])).toEqual([
        ["e4 d5", 3 / 19],
        ["e4 e6", 2 / 19],
    ]);
    expect(gaps[0].played.map(({ san }) => san).sort()).toEqual(["Nc3", "e5", "exd5"]);
    expect(covered).toBeCloseTo(14 / 19);
});

test("bullet games barely count", async () => {
    const list = [...games(10, "1. e4 e5 2. Nf3"), ...games(5, "1. e4 c5 2. Nf3")];
    expect((await gapsOf(await read(list))).gaps).toEqual([]);

    const bullet = games(10, "1. e4 c5 2. Nf3", { control: "60" });
    const played = await read([...games(10, "1. e4 e5 2. Nf3"), ...bullet]);
    const lichess = async (): Promise<Reply[]> => [
        { san: "e5", share: 0.6 },
        { san: "c5", share: 0.4 },
    ];
    const { gaps } = await gapsOf(played, { repliesTo: lichess });
    // Diez partidas de un minuto no llegan a dos de diez.
    expect(gaps.map(({ line }) => line)).toEqual([["e4", "c5"]]);
    expect(gaps[0].played[0].games).toBe(10);
});

test("a usual answer that loses is a gap only for the games where it is played", async () => {
    const bad = games(5, "1. e4 e5 2. Qh5");
    const errors = new Map([[bad[0].key, new Set([2])]]);
    const played = await read([...bad, ...games(5, "1. e4 e5 2. Nf3")], errors);
    const { gaps, covered } = await gapsOf(played);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ line: ["e4", "e5"], reach: 0.5, error: { san: "Qh5" } });
    expect(covered).toBe(0.5);
});

test("a chosen answer closes the gap and is followed from there", async () => {
    const played = await read(games(20, "1. e4 e5 2. Nf3"));
    const repliesTo = async (fen: string): Promise<Reply[]> =>
        positionKey(fen) === positionKey(after("e4"))
            ? [{ san: "c5", share: 1 }]
            : [{ san: "d6", share: 1 }];
    const chosen = new Map([[positionKey(after("e4 c5")), "Nf3"]]);
    expect((await gapsOf(played, { repliesTo })).gaps).toMatchObject([{ line: ["e4", "c5"] }]);
    expect(await gapsOf(played, { repliesTo, chosen })).toEqual({ gaps: [], covered: 1 });
    // Una jugada más allá, lo que falta es lo siguiente.
    const { gaps } = await gapsOf(played, { repliesTo, chosen, depth: 3 });
    expect(gaps).toMatchObject([{ line: ["e4", "c5", "Nf3", "d6"], played: [] }]);
});

test("the same position by another order is a single gap", async () => {
    const played = await read([...games(5, "1. d4 d5 2. c4 e6"), ...games(5, "1. c4 e6 2. d4 d5")]);
    const { gaps } = await gapsOf(played, { depth: 3 });
    expect(gaps).toHaveLength(1);
    expect(gaps[0].reach).toBe(1);
});

test("rare replies are left out", async () => {
    const played = await read(games(20, "1. e4 e5 2. Nf3"));
    const repliesTo = async (): Promise<Reply[]> => [
        { san: "e5", share: 0.991 },
        { san: "a5", share: 0.009 },
    ];
    expect(await gapsOf(played, { repliesTo })).toEqual({ gaps: [], covered: 1 });
});

test("black answers the first move, and helped games do not count", async () => {
    const black = { player: "black" as const };
    const played = (
        await readPlayed(
            [
                ...games(5, "1. e4 c5", black),
                ...games(5, "1. d4 d5", { ...black, assisted: true }),
                ...games(5, "1. d4 d5", { ...black, fen: after("e4") }),
                ...games(5, "1. d4 d5"),
            ],
            new Map(),
        )
    ).black;
    expect(played.weight).toBe(5);
    const repliesTo = async (): Promise<Reply[]> => [
        { san: "e4", share: 0.5 },
        { san: "d4", share: 0.5 },
    ];
    const { gaps } = await gapsOf(played, { side: "black", depth: 1, repliesTo });
    expect(gaps).toMatchObject([{ line: ["d4"], played: [] }]);
});

test("a setup is where the piece ends with the pawns it has behind", () => {
    const setup = (line: string, san: string) => {
        const [position] = positionFromFen(after(line));
        return setupAfter(position!, san);
    };
    // El orden de las jugadas propias no importa.
    expect(setup("e4 e5 Nf3 Nc6", "Bc4")).toBe(setup("e4 c5", "Bc4"));
    expect(setup("e4 e5", "d4")).not.toContain("|");
    // Rey en g1, no en la casilla de la torre.
    expect(setup("e4 e5 Nf3 Nc6 Bc4 Bc5", "O-O")).toMatch(/\|king6$/);
});

test("proposes the engine's move, the masters' and the one that fits", async () => {
    const line = (uci: string, value: number): EngineLine => ({
        moves: [uci],
        score: { type: "cp", value },
        depth: 20,
    });
    // 2.Dh5 la juegan los maestros de esta prueba, pero pierde demasiado.
    evaluateMoves.mockResolvedValue({
        status: "ok",
        data: [line("g1f3", 40), line("b1c3", 35), line("f1c4", 20), line("d1h5", -80)],
    });
    const played = await read(games(4, "1. e4 e6 2. Bc4"));
    const fen = after("e4 e5");
    const gap = { fen, position: positionKey(fen), line: ["e4", "e5"], played: [], error: null };
    const move = (san: string, white: number) => ({ san, white, draws: 0, black: 0 });
    const proposals = await propose({
        gap: { ...gap, reach: 1 } satisfies Gap,
        masters: [move("Qh5", 50), move("Nc3", 30), move("Nf3", 20)],
        played,
        engine: { path: "/sf", threads: 4, memoryMb: 256 },
    });
    expect(proposals.map(({ san, reasons }) => [san, reasons])).toEqual([
        ["Nf3", [{ type: "engine" }]],
        ["Nc3", [{ type: "masters", share: 0.3, games: 100 }]],
        ["Bc4", [{ type: "structure", games: 4, pawn: false }]],
    ]);
});

test("writes lines and moves with their number", () => {
    expect(formatLine(["e4", "c5", "Nf3"], (san) => san)).toBe("1.e4 c5 2.Nf3");
    expect(formatMove(3, "d6")).toBe("2...d6");
    expect(formatMove(4, "d4")).toBe("3.d4");
});
