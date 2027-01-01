import { expect, test, vi } from "vitest";
import type { NormalizedGame } from "@/bindings";
import type { Fact, GameReview, Grade, Mistake } from "../../contract";
import type { StoredGame } from "../../games/library";
import {
    byTime,
    equivalentGames,
    paces,
    shortShare,
    type OwnMove,
    trendGame,
    trends,
} from "../trends";
import { game, moves, repeat } from "./games";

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

const error = (move: Partial<OwnMove> = {}) => moves(1, { error: "allowedTactic", ...move });

test("summarizes an analyzed game without losing what each move was", () => {
    const stored = {
        source: "chesscom",
        game: {
            white: "Ana",
            black: "Berta",
            result: "0-1",
            time_control: "60",
            fen: "",
            moves: "1. e4 { [%clk 0:00:59] } e5 { [%clk 0:00:58] } 2. Nf3 { [%clk 0:00:20] } Nc6 { [%clk 0:00:50] } 3. Bc4 { [%clk 0:00:05] } Bc5 { [%clk 0:00:40] }",
        } as unknown as NormalizedGame,
    } as StoredGame;
    const verdict = (ply: number, grade: Grade, winChanceBest = 50) => ({
        ply,
        verdict: { grade, winChanceBest, winChancePlayed: 30 },
    });
    const fork = {
        kind: { type: "fork" },
        favors: "white",
        weight: 0.8,
        evidence: { line: 0, ply: 1 },
    } as unknown as Fact;
    const review = {
        key: "k",
        player: "black",
        opening: "Italian Game: Giuoco Piano",
        moves: [
            verdict(0, "best"),
            verdict(1, "best"),
            verdict(2, "best"),
            verdict(3, "blunder"),
            verdict(4, "best"),
            // Ya estaba perdido: aquí no se podía fallar.
            verdict(5, "best", 4),
        ],
        mistakes: [
            { ...verdict(1, "inaccuracy"), facts: [] },
            { ...verdict(3, "blunder"), facts: [fork] },
        ] as unknown as Mistake[],
    } as GameReview;

    expect(trendGame(stored, review)).toEqual({
        key: "k",
        pace: "bullet",
        weight: expect.closeTo(0.129),
        opening: "Italian Game",
        side: "black",
        moves: [
            { ply: 1, phase: "opening", clock: "plenty", error: null, motif: null },
            { ply: 3, phase: "opening", clock: "plenty", error: "allowedTactic", motif: "fork" },
        ],
        style: expect.objectContaining({ firstMove: { against: "e4", san: "e5" } }),
    });
    const white = { ...review, player: "white", mistakes: [] } as GameReview;
    expect(trendGame(stored, white).moves.map(({ clock }) => clock)).toEqual([
        "plenty",
        "some",
        "low",
    ]);
});

test("a group needs 20 games of its own", () => {
    const endgame = moves(10, { phase: "endgame" });
    const games = repeat(30, (i) => game([...moves(10), ...(i < 19 ? endgame : [])]));
    const [opening, middlegame, short] = trends(games).phases;
    expect(opening).toMatchObject({ games: 30, moves: 300, rate: 0 });
    expect(middlegame).toMatchObject({ games: 0, rate: null });
    expect(short).toMatchObject({ key: "endgame", games: 19, rate: null, worseThan: null });
    expect(trends(games.slice(0, 19)).themes).toEqual([]);
});

test("only a clear difference stands out", () => {
    const endgames = (errors: (i: number) => number) =>
        trends(
            repeat(40, (i) =>
                game([
                    ...moves(19),
                    ...(i % 2 ? error() : moves(1)),
                    ...moves(10, { phase: "endgame" }),
                    ...Array(errors(i))
                        .fill(error({ phase: "endgame" }))
                        .flat(),
                ]),
            ),
        ).phases[2];
    const clear = endgames((i) => 1 + (i % 2));
    expect(clear.worseThan).toBeCloseTo(2.5);
    expect(clear.rate).toBeGreaterThan(10);
    // Los mismos errores, pero casi todos en dos partidas: no es una costumbre.
    expect(endgames((i) => (i < 2 ? 30 : 0))).toMatchObject({ errors: 60, worseThan: null });
});

test("moves without a clock are not compared with the rest", () => {
    const games = repeat(25, (i) =>
        game([
            ...moves(5, { clock: "plenty" }),
            ...moves(3, { clock: "low" }),
            ...(i % 5 ? error({ clock: "low" }) : moves(1, { clock: "low" })),
        ]),
    );
    // Partidas por días llenas de errores: no deben tapar los del apuro.
    const daily = repeat(25, () => game(error(), { pace: "correspondence" }));
    const low = trends([...games, ...daily]).clocks[2];
    expect(low).toMatchObject({ key: "low", games: 25, worseThan: 0 });
    expect(trends(daily).clocks).toEqual([]);
});

test("openings are told apart by side, and the rare ones are only counted", () => {
    const games = [
        ...repeat(20, () => game(moves(10), { opening: "Ruy Lopez" })),
        ...repeat(20, () =>
            game([...moves(9), ...error()], { opening: "Ruy Lopez", side: "black" }),
        ),
        ...repeat(3, () => game(moves(10), { opening: "Bird Opening" })),
        ...repeat(2, () => game(moves(10))),
    ];
    const { openings, otherOpenings } = trends(games);
    expect(openings.map(({ key, rate }) => [key.side, rate])).toEqual([
        ["black", 10],
        ["white", 0],
    ]);
    expect(otherOpenings).toBe(5);
});

test("counts kinds of mistakes and time controls", () => {
    const games = [
        ...repeat(20, () => game([...error(), ...error({ error: "unclear" })], { pace: "bullet" })),
        ...repeat(5, () => game(error(), { pace: "rapid" })),
    ];
    expect(trends(games).themes).toEqual([
        { theme: "allowedTactic", errors: 25, share: 25 / 45 },
        { theme: "unclear", errors: 20, share: 20 / 45 },
    ]);
    expect(paces(games)).toMatchObject([
        { key: "bullet", games: 20, rate: 100 },
        { key: "rapid", games: 5, rate: null },
    ]);
});

test("long games lead: short ones barely move the result or what stands out", () => {
    const clean = [...moves(10), ...moves(10, { phase: "endgame" })];
    const failing = [
        ...moves(10),
        ...moves(9, { phase: "endgame" }),
        ...error({ phase: "endgame" }),
    ];
    const long = repeat(25, () => game(clean));
    const short = repeat(100, () => game(failing, { weight: 0.1 }));
    const endgame = (weigh?: typeof byTime) => trends([...long, ...short], weigh).phases[2];
    expect(endgame()).toMatchObject({ rate: 8, worseThan: 0 });
    // Cien de peso 0,1 cuentan como diez.
    expect(endgame(byTime).rate).toBeCloseTo((10 * 10) / 35);
    const [theme] = trends(
        [
            ...long,
            ...repeat(5, () => game(error({ error: "positional" }))),
            ...repeat(20, () => game(error(), { weight: 0.1 })),
        ],
        byTime,
    ).themes;
    expect(theme).toMatchObject({ theme: "positional", errors: 5 });
});

test("the minimum is measured in ten-minute games", () => {
    const own = (count: number, weight: number) => repeat(count, () => game(moves(10), { weight }));
    const games = [...own(3, 1), ...own(4, 0.5), ...own(50, 0.1)];
    const { missing, themes, phases } = trends(games, byTime);
    expect({ missing, themes, rate: phases[0].rate }).toEqual({
        missing: 10,
        themes: [],
        rate: null,
    });
    expect(shortShare(games)).toBeCloseTo(0.7);
    expect(trends(own(50, 0.1)).missing).toBe(0);
    expect(trends(own(200, 0.1), byTime).missing).toBe(0);
    expect(trends(own(19, 1), byTime).missing).toBe(1);
    expect(equivalentGames([1, 1, 0.5, 0.5])).toBe(3);
    // Las de correspondencia no son cortas.
    const daily = repeat(10, () => game(moves(10), { weight: 0.5, pace: "correspondence" }));
    expect(shortShare([...daily, ...own(10, 0.5)])).toBeCloseTo(0.5);
});

test("a tactic counts as repeated only from five mistakes on", () => {
    const fork = error({ motif: "fork" });
    const missed = error({ motif: "fork", error: "missedTactic" });
    const pin = error({ motif: "pin" });
    const material = error({ motif: "materialChange" });
    const games = repeat(30, (i) =>
        game([...moves(5), ...material, ...(i < 4 ? [...fork, ...pin] : i < 7 ? missed : [])]),
    );
    expect(trends(games).motifs).toEqual([{ motif: "fork", errors: 7, allowed: 4 }]);
});
