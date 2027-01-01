import { getDefaultStore } from "jotai";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { memoryAtom, threadsAtom } from "../../resources";
import type { StoredGame } from "../library";
import {
    cancelReview,
    importAtom,
    queueAtom,
    requestReview,
    reviewLimitAtom,
    reviewSpeedAtom,
    setReviewLimit,
    setReviewsPaused,
    syncGames,
} from "../queue";

const mocks = vi.hoisted(() => ({
    games: [] as StoredGame[],
    reviewed: [] as { key: string; outdated?: boolean }[],
    reviewGame: vi.fn(),
    syncAccounts: vi.fn(async (): Promise<string[]> => []),
}));

vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn(async () => {}) }));
vi.mock("@/state/atoms", async () => {
    const { atom } = await import("jotai");
    return {
        databaseConversionStateAtom: atom({}),
        enginesAtom: atom([
            { type: "local", name: "Otro", version: "1", path: "otro" },
            { type: "local", name: "Stockfish 19", version: "19", path: "sf" },
        ]),
        sessionsAtom: atom([]),
    };
});
vi.mock("../library", () => ({
    importPgnText: vi.fn(),
    storedGames: async () => mocks.games,
    syncAccounts: mocks.syncAccounts,
}));
vi.mock("../pgn", () => ({
    startTime: () => null,
    toReview: (game: unknown, player: string) => ({
        review: { game, player, moves: ["e2e4"] },
        fens: [],
    }),
}));
vi.mock("@/bindings", () => ({
    commands: {
        reviewedGames: async () => ({ status: "ok", data: mocks.reviewed }),
        getOpeningFromFens: async () => ({ status: "error", error: "No opening found" }),
        reviewGame: mocks.reviewGame,
    },
}));

const store = getDefaultStore();
const ok = { status: "ok", data: {} };
const game = (key: string, player: "white" | null = "white", time_control = "600+0") =>
    ({ key, source: "lichess", game: { key, time_control }, player }) as unknown as StoredGame;
const order = () => mocks.reviewGame.mock.calls.map(([, { game }]) => game.key);
const idle = () =>
    vi.waitFor(() => expect(store.get(queueAtom)).toMatchObject({ waiting: [], reviewing: null }));

beforeEach(() => {
    store.set(reviewLimitAtom, 50);
    store.set(queueAtom, { waiting: [], reviewing: null, failed: {} });
    setReviewsPaused(false);
    mocks.games = [];
    mocks.reviewed = [];
    mocks.reviewGame.mockReset().mockResolvedValue(ok);
    mocks.syncAccounts.mockReset().mockResolvedValue([]);
});

test("after importing, reviews what is missing, one game at a time", async () => {
    mocks.games = [game("a"), game("hecha"), game("ajena", null), game("b")];
    mocks.reviewed = [{ key: "hecha" }];
    let running = 0;
    mocks.reviewGame.mockImplementation(async () => {
        expect(++running).toBe(1);
        await Promise.resolve();
        running--;
        return ok;
    });
    await syncGames();
    await vi.waitFor(() => expect(mocks.reviewGame).toHaveBeenCalledTimes(2));
    await idle();
    expect(order()).toEqual(["a", "b"]);
    expect(mocks.reviewGame.mock.calls[0][0]).toMatchObject({ path: "sf" });
});

test("only the latest games are reviewed without asking", async () => {
    mocks.games = Array.from({ length: 150 }, (_, i) => game(`g${i}`));
    await syncGames();
    await vi.waitFor(() => expect(mocks.reviewGame).toHaveBeenCalledTimes(50));
    await idle();
    expect(order().at(-1)).toBe("g49");
});

test("changing the limit rebuilds the queue and keeps what was requested", async () => {
    setReviewsPaused(true);
    mocks.games = [game("a"), game("ajena", null), game("b"), game("c"), game("vieja")];
    mocks.reviewed = [{ key: "a" }];
    const waiting = () => store.get(queueAtom).waiting.map(({ stored }) => stored.key);
    requestReview(game("vieja"));
    setReviewLimit(3);
    await vi.waitFor(() => expect(waiting()).toEqual(["vieja", "b", "c"]));
    setReviewLimit(2);
    await vi.waitFor(() => expect(waiting()).toEqual(["vieja", "b"]));
});

test("requested games go first, and can be cancelled or paused", async () => {
    setReviewsPaused(true);
    requestReview(game("a"));
    requestReview(game("b"));
    requestReview(game("c"));
    cancelReview("b");
    expect(mocks.reviewGame).not.toHaveBeenCalled();
    setReviewsPaused(false);
    await idle();
    expect(order()).toEqual(["c", "a"]);
    expect(() => requestReview(game("d", null))).toThrow();
});

test("a failed game is kept apart, and a broken engine stops the queue", async () => {
    mocks.reviewGame
        .mockResolvedValueOnce({ status: "error", error: "Illegal move" })
        .mockResolvedValueOnce(ok)
        .mockResolvedValue({ status: "error", error: "Engine error" });
    setReviewsPaused(true);
    for (const key of ["f", "e", "d", "c", "b", "a"]) requestReview(game(key));
    setReviewsPaused(false);
    await idle();
    expect(order()).toEqual(["a", "b", "c", "d", "e"]);
    expect(Object.keys(store.get(queueAtom).failed)).toEqual(["a", "c", "d", "e"]);
});

test("sync errors are shown, and the pending games are still reviewed", async () => {
    mocks.games = [game("a")];
    mocks.syncAccounts.mockResolvedValue(["Ana: 429"]);
    await syncGames();
    expect(store.get(importAtom)).toEqual({ importing: false, error: "Ana: 429" });
    await vi.waitFor(() => expect(order()).toEqual(["a"]));
});

test("outdated reviews are repeated after the games without any", async () => {
    mocks.games = ["a", "b", "c"].map((key) => game(key));
    mocks.reviewed = [{ key: "a", outdated: true }, { key: "b" }];
    await syncGames();
    await vi.waitFor(() => expect(order()).toEqual(["c", "a"]));
});

test("the more time a game has, the sooner it is reviewed", async () => {
    const games = {
        bullet: "60+0",
        blitz1: "180+2",
        lenta1: "900+10",
        blitz2: "300+0",
        lenta2: "600",
    };
    mocks.games = Object.entries(games).map(([key, control]) => game(key, "white", control));
    await syncGames();
    await vi.waitFor(() => expect(mocks.reviewGame).toHaveBeenCalledTimes(5));
    await idle();
    expect(order()).toEqual(["lenta1", "lenta2", "blitz2", "blitz1", "bullet"]);
});

test("the engine gets the chosen resources, and the speed does not depend on them", async () => {
    onTestFinished(() => {
        vi.restoreAllMocks();
        store.set(threadsAtom, 4);
        store.set(memoryAtom, 256);
    });
    store.set(threadsAtom, 8);
    store.set(memoryAtom, 512);
    store.set(reviewSpeedAtom, null);
    vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValueOnce(500);
    requestReview(game("a"));
    await idle();
    expect(mocks.reviewGame.mock.calls[0][0]).toEqual({ path: "sf", threads: 8, memoryMb: 512 });
    // Medio segundo con 8 hilos es uno con 4.
    expect(store.get(reviewSpeedAtom)).toBe(1);
});
