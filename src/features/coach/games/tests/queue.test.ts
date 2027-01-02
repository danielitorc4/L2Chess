import { getDefaultStore } from "jotai";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { sessionsAtom } from "@/state/atoms";
import type { Session } from "@/utils/session";
import { activeProfileAtom } from "../../profiles";
import { memoryAtom, threadsAtom } from "../../resources";
import type { StoredGame } from "../library";
import {
    cancelReview,
    chooseReviews,
    importAtom,
    queueAtom,
    requestReview,
    reviewLimitAtom,
    reviewSpeedAtom,
    selectionAtom,
    setReviewsPaused,
    syncGames,
    updateQueue,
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
vi.mock("../pgn", async (original) => ({
    startTime: (await original<typeof import("../pgn")>()).startTime,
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
    store.set(selectionAtom, null);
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

/** Una partida con fecha: `day` cuenta desde el 1 de enero. */
const dated = (key: string, day: number, control?: string) => {
    const stored = game(key, "white", control);
    const date = `2027.01.${String(day).padStart(2, "0")}`;
    return { ...stored, game: { ...stored.game, date, time: "12:00:00" } };
};
const waiting = () => store.get(queueAtom).waiting.map(({ stored }) => stored.key);

test("only the chosen games are reviewed, in the chosen order, and the ones played later", async () => {
    setReviewsPaused(true);
    const [a, b, c, d] = [dated("a", 4), dated("b", 3), dated("c", 2), dated("d", 1)];
    mocks.games = [a, b, c, d];
    requestReview(c);
    chooseReviews([d, a], mocks.games);
    await vi.waitFor(() => expect(waiting()).toEqual(["d", "a"]));

    // Al volver a abrir la app la cola empieza vacía, pero se recuerda lo elegido.
    store.set(queueAtom, { waiting: [], reviewing: null, failed: {} });
    mocks.reviewed = [{ key: "d" }];
    mocks.games = [dated("nueva", 5), ...mocks.games];
    await syncGames();
    await vi.waitFor(() => expect(waiting()).toEqual(["a", "nueva"]));
});

test("each profile keeps its own choice, also after renaming it", async () => {
    setReviewsPaused(true);
    const ana = { player: "Ana", chessCom: { username: "ana1" } } as Session;
    const eva = { player: "Eva", chessCom: { username: "eva1" } } as Session;
    onTestFinished(() => {
        store.set(sessionsAtom, []);
        localStorage.clear();
    });
    store.set(sessionsAtom, [ana, eva]);
    mocks.games = [dated("a", 2), dated("b", 1)];
    chooseReviews([mocks.games[1]], mocks.games);
    await vi.waitFor(() => expect(waiting()).toEqual(["b"]));

    store.set(activeProfileAtom, "Eva");
    mocks.games = [dated("c", 2), dated("d", 1)];
    updateQueue();
    await vi.waitFor(() => expect(waiting()).toEqual(["c", "d"]));

    store.set(sessionsAtom, [{ ...ana, player: "Anita" }, eva]);
    store.set(activeProfileAtom, "Anita");
    mocks.games = [dated("a", 2), dated("b", 1)];
    updateQueue();
    await vi.waitFor(() => expect(waiting()).toEqual(["b"]));
});

test("repeating old reviews does not use up what was asked for", async () => {
    setReviewsPaused(true);
    mocks.games = [dated("vieja", 4), dated("a", 3), dated("b", 2)];
    mocks.reviewed = [{ key: "vieja", outdated: true }];
    chooseReviews([mocks.games[1], mocks.games[2]], mocks.games);
    await vi.waitFor(() => expect(waiting()).toEqual(["a", "b", "vieja"]));
});

test("choosing a failed game tries it again", async () => {
    setReviewsPaused(true);
    mocks.games = [dated("a", 2), dated("b", 1)];
    store.set(queueAtom, { waiting: [], reviewing: null, failed: { a: "x", b: "x" } });
    chooseReviews([mocks.games[0]], mocks.games);
    await vi.waitFor(() => expect(waiting()).toEqual(["a"]));
    expect(Object.keys(store.get(queueAtom).failed)).toEqual(["b"]);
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
