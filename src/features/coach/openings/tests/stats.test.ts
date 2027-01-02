import { beforeEach, expect, test, vi } from "vitest";
import type { OpeningMove } from "../../contract";
import type { Session } from "@/utils/session";
import { loadOpening, ownRatings, ratingRange } from "../stats";

const mocks = vi.hoisted(() => ({
    saved: new Map<string, { moves: unknown[]; fetchedAt: string }>(),
    getLichessGames: vi.fn(),
    getMasterGames: vi.fn(),
    searchPosition: vi.fn(),
}));
vi.mock("@/bindings", () => ({
    commands: {
        storedOpening: async (query: string) => ({
            status: "ok",
            data: mocks.saved.get(query) ?? null,
        }),
        saveOpening: async (query: string, moves: OpeningMove[]) => {
            mocks.saved.set(query, { moves, fetchedAt: new Date().toISOString() });
            return { status: "ok", data: null };
        },
    },
}));
vi.mock("@/state/atoms", async () => {
    const { atom } = await import("jotai");
    return { enginesAtom: atom([]), sessionsAtom: atom([]), referenceDbAtom: atom(null) };
});
vi.mock("@/utils/db", () => ({ searchPosition: mocks.searchPosition }));
vi.mock("@/utils/lichess/api", () => ({
    getLichessGames: mocks.getLichessGames,
    getMasterGames: mocks.getMasterGames,
}));

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const question = {
    fen: AFTER_E4,
    source: "players" as const,
    ratings: [1400, 1600] as (1400 | 1600)[],
    speed: "slow" as const,
    token: "token",
    database: "/base.duckdb",
};
const online = { uci: "e7e5", san: "e5", averageRating: 1500, white: 50, draws: 10, black: 40 };
const e5 = { san: "e5", white: 50, draws: 10, black: 40 };
const fromBase = { san: "c5", white: 2, draws: 1, black: 1 };

beforeEach(() => {
    mocks.saved.clear();
    mocks.getLichessGames.mockReset().mockResolvedValue({ moves: [online] });
    mocks.getMasterGames.mockReset().mockResolvedValue({ moves: [online] });
    mocks.searchPosition.mockReset().mockResolvedValue([
        [
            { move: "*", total: 9, white: 9, draw: 0, black: 0 },
            { move: "c5", total: 4, white: 2, draw: 1, black: 1 },
        ],
        [],
    ]);
});

test("downloads once, and the order of moves that led there does not matter", async () => {
    const first = await loadOpening(question);
    expect(first).toMatchObject({ moves: [e5], problem: null });
    expect(mocks.getLichessGames).toHaveBeenCalledWith(
        AFTER_E4,
        expect.objectContaining({ ratings: [1400, 1600], speeds: ["rapid", "classical"] }),
        "token",
    );

    const sameLater = AFTER_E4.replace("0 1", "4 7");
    expect(await loadOpening({ ...question, fen: sameLater })).toMatchObject({ moves: [e5] });
    expect(mocks.getLichessGames).toHaveBeenCalledTimes(1);

    await loadOpening({ ...question, speed: "blitz" });
    expect(mocks.getLichessGames).toHaveBeenCalledTimes(2);
    await loadOpening({ ...question, source: "masters" });
    expect(mocks.getMasterGames).toHaveBeenCalledTimes(1);
});

test("offline it shows what was saved, however old, and then the local database", async () => {
    await loadOpening(question);
    for (const entry of mocks.saved.values()) entry.fetchedAt = "2020-01-01T00:00:00Z";
    mocks.getLichessGames.mockRejectedValue(new Error("offline"));
    expect(await loadOpening(question)).toEqual({
        moves: [e5],
        fetchedAt: "2020-01-01T00:00:00Z",
        problem: "connection",
    });

    mocks.saved.clear();
    expect(await loadOpening(question)).toEqual({
        moves: [fromBase],
        fetchedAt: null,
        problem: "connection",
    });
});

test("without a valid session it uses the local database with the same filters", async () => {
    const local = { moves: [fromBase], fetchedAt: null, problem: "session" };
    expect(await loadOpening({ ...question, token: undefined })).toEqual(local);
    expect(mocks.getLichessGames).not.toHaveBeenCalled();
    expect(mocks.searchPosition.mock.calls[0][0]).toMatchObject({
        path: "/base.duckdb",
        range1: [1400, 1799],
        range2: [1400, 1799],
    });

    mocks.getMasterGames.mockRejectedValue(new Error("Failed: 401 Unauthorized"));
    expect(await loadOpening({ ...question, source: "masters" })).toEqual(local);
    expect(mocks.searchPosition.mock.calls[1][0]).toMatchObject({ range1: [2400, 4000] });

    const nothing = { ...question, token: undefined, database: null };
    expect(await loadOpening(nothing)).toMatchObject({ moves: [], problem: "session" });
});

test("my level comes from the Lichess rating, or from the level chosen in Explain", () => {
    const session = (rating: number, prov = false) =>
        [{ lichess: { account: { perfs: { rapid: { games: 40, rating, prov } } } } }] as Session[];
    expect(ownRatings(session(1510), "beginner")).toEqual([1400, 1600]);
    expect(ownRatings(session(1500), "beginner")).toEqual([1400, 1600]);
    expect(ownRatings(session(2900), "beginner")).toEqual([2500]);
    expect(ownRatings(session(1510, true), "beginner")).toEqual([0, 1000]);
    expect(ownRatings([], "intermediate")).toEqual([1200, 1400, 1600]);
    expect(ratingRange([1200, 1400, 1600])).toEqual({ from: 1200, to: 1799 });
    expect(ratingRange([2200, 2500])).toEqual({ from: 2200, to: null });
});
