import { beforeEach, expect, test, vi } from "vitest";
import type { NormalizedGame } from "@/bindings";
import type { Session } from "@/utils/session";
import { importPgnText, storedGames, syncAccounts } from "../library";

const mocks = vi.hoisted(() => ({
    fetch: vi.fn(),
    stored: [] as NormalizedGame[],
    written: [] as string[],
    convertPgn: vi.fn(async () => ({ status: "ok", data: null })),
    emit: vi.fn(async () => {}),
}));

vi.mock("@tauri-apps/plugin-http", () => ({ fetch: mocks.fetch }));
vi.mock("@tauri-apps/api/path", () => ({ resolve: async (...parts: string[]) => parts.join("/") }));
vi.mock("@tauri-apps/plugin-fs", () => ({
    exists: async () => mocks.stored.length > 0,
    remove: async () => {},
    writeTextFile: async (_: string, text: string) => void mocks.written.push(text),
}));
vi.mock("@/utils/directories", () => ({ getDatabasesDir: async () => "db" }));
vi.mock("@/utils/db", () => ({ query_games: async () => ({ data: mocks.stored }) }));
vi.mock("@/state/atoms", async () => ({ sessionsAtom: (await import("jotai")).atom([]) }));
vi.mock("@/bindings", () => ({
    commands: { convertPgn: mocks.convertPgn },
    events: { progressEvent: { emit: mocks.emit } },
}));

const pgn = (black: string, time: string) =>
    `[White "Ana"]\n[Black "${black}"]\n[UTCDate "2026.12.31"]\n[UTCTime "${time}"]\n\n1. e4 e5 *\n`;

const inDatabase = {
    white: "Ana",
    black: "Luis",
    date: "2026.12.31",
    time: "10:00:00",
    moves: "1.e4 e5",
} as NormalizedGame;

const lichess = { lichess: { username: "ana", account: { username: "Ana" } } } as Session;
const chessCom = { chessCom: { username: "Ana" } } as Session;

beforeEach(() => {
    vi.clearAllMocks();
    mocks.stored = [];
    mocks.written = [];
});

test("only the new Lichess games are saved", async () => {
    mocks.stored = [inDatabase];
    mocks.fetch
        .mockResolvedValueOnce(
            new Response(pgn("Luis", "10:00:00") + "\n" + pgn("Eva", "11:00:00")),
        )
        .mockResolvedValueOnce(new Response(""));
    expect(await syncAccounts([lichess])).toEqual([]);

    const [live, correspondence] = mocks.fetch.mock.calls.map(([url]) => new URL(url));
    expect(live.searchParams.get("clocks")).toBe("true");
    expect(Number(live.searchParams.get("since"))).toBe(Date.UTC(2026, 11, 30, 10));
    expect(correspondence.searchParams.get("perfType")).toBe("correspondence");
    expect(mocks.written).toHaveLength(1);
    expect(mocks.written[0]).toContain("Eva");
    expect(mocks.written[0]).not.toContain("Luis");
    expect(mocks.convertPgn).toHaveBeenCalledWith(
        ["db/Ana_lichess_new.pgn"],
        "db/Ana_lichess.duckdb",
        null,
        "Ana Lichess",
        null,
    );
});

test("the first Lichess download is saved in batches", async () => {
    const batch = Array.from({ length: 1000 }, (_, i) =>
        pgn("Eva", new Date(i * 1000).toISOString().slice(11, 19)),
    );
    mocks.fetch
        .mockResolvedValueOnce(new Response(batch.map((g) => `[Event "x"]\n${g}`).join("\n")))
        .mockResolvedValueOnce(new Response(pgn("Luis", "10:00:00")));
    expect(await syncAccounts([lichess])).toEqual([]);
    expect(mocks.convertPgn).toHaveBeenCalledTimes(2);
    const next = new URL(mocks.fetch.mock.calls[1][0]).searchParams;
    expect(next.get("sort")).toBe("dateAsc");
    expect(Number(next.get("since"))).toBe(Date.UTC(2026, 11, 31, 0, 16, 39));
});

test("reads the Chess.com archives since the last game, without variants", async () => {
    mocks.stored = [inDatabase];
    const base = "https://api.chess.com/pub/player/ana/games";
    mocks.fetch.mockImplementation(async (url: string) =>
        Response.json(
            url.endsWith("archives")
                ? { archives: [`${base}/2026/11`, `${base}/2026/12`, `${base}/2027/01`] }
                : {
                      games: [
                          {
                              rules: "chess",
                              pgn: pgn("Eva", url.endsWith("12") ? "11:00:00" : "12:00:00"),
                          },
                          { rules: "chess960", pgn: pgn("Variante", "13:00:00") },
                          { rules: "chess", pgn: null },
                      ],
                  },
        ),
    );
    expect(await syncAccounts([chessCom])).toEqual([]);
    expect(mocks.fetch.mock.calls.map(([url]) => url.slice(base.length))).toEqual([
        "/archives",
        "/2026/12",
        "/2027/01",
    ]);
    expect(mocks.written).toHaveLength(2);
    expect(mocks.written.join()).not.toContain("Variante");
});

test("a failing account does not stop the others", async () => {
    mocks.fetch
        .mockResolvedValueOnce(new Response("", { status: 404 }))
        .mockResolvedValueOnce(Response.json({ archives: [] }));
    const errors = await syncAccounts([lichess, chessCom]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("404");
    expect(mocks.convertPgn).not.toHaveBeenCalled();
    expect(mocks.emit).toHaveBeenLastCalledWith({
        id: "chesscom_Ana",
        progress: 100,
        finished: true,
    });
});

test("pasting the same game twice adds it once", async () => {
    const text = `${pgn("Eva", "11:00:00")}\n${pgn("Eva", "11:00:00")}`;
    expect(await importPgnText(text)).toBe(1);
});

test("a game in an account and in an imported PGN is listed once", async () => {
    // Las dos bases, la de la cuenta y la de PGN, devuelven la misma partida.
    mocks.stored = [inDatabase, { ...inDatabase, time: "11:00:00" }];
    const games = await storedGames([lichess], [lichess]);
    expect(games.map(({ source, game }) => [source, game.time])).toEqual([
        ["lichess", "11:00:00"],
        ["lichess", "10:00:00"],
    ]);
});

test("imported games of another profile are left out, and those of nobody are not", async () => {
    const eva = { player: "Perfil", chessCom: { username: "Eva" } } as Session;
    const other = (white: string, black: string, hour: number) => ({
        ...inDatabase,
        white,
        black,
        time: `${hour}:00:00`,
    });
    mocks.stored = [
        other("EVA", "Luis", 13),
        other("Perfil", "Luis", 12),
        other("Eva", "Ana", 11),
        other("Marta", "Luis", 10),
    ];
    const games = await storedGames([lichess], [lichess, eva]);
    expect(games.map(({ game, player }) => [game.white, player])).toEqual([
        ["Eva", "black"],
        ["Marta", null],
    ]);
});

test("slow games are found behind many bullet games", async () => {
    const at = (i: number) => new Date(Date.UTC(2026, 11, 31, 20) - i * 60_000);
    mocks.stored = Array.from({ length: 400 }, (_, i) => ({
        ...inDatabase,
        time: at(i).toISOString().slice(11, 19),
        time_control: i === 300 ? "600+0" : "60+0",
    }));
    const games = await storedGames([lichess], [lichess]);
    expect(games).toHaveLength(201);
    expect(games.at(-1)?.game.time_control).toBe("600+0");
});

test("waits when the server asks to slow down, but not forever", async () => {
    vi.useFakeTimers();
    try {
        const busy = () => new Response("", { status: 429 });
        mocks.fetch
            .mockResolvedValueOnce(busy())
            .mockResolvedValueOnce(Response.json({ archives: [] }));
        const sync = syncAccounts([chessCom]);
        await vi.advanceTimersByTimeAsync(59_000);
        expect(mocks.fetch).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1_000);
        expect(await sync).toEqual([]);

        mocks.fetch.mockReset().mockImplementation(async () => busy());
        const failing = syncAccounts([chessCom]);
        await vi.advanceTimersByTimeAsync(600_000);
        expect((await failing)[0]).toContain("429");
        expect(mocks.fetch).toHaveBeenCalledTimes(4);
    } finally {
        vi.useRealTimers();
    }
});
