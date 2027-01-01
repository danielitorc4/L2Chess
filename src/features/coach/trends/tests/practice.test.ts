import { expect, test, vi } from "vitest";
import { loadExercises, pickMistakes } from "../practice";
import { game, moves, repeat } from "./games";

const { getGameReview } = vi.hoisted(() => ({ getGameReview: vi.fn() }));
vi.mock("@/bindings", () => ({ commands: { getGameReview } }));
vi.mock("@/state/atoms", () => ({}));
vi.mock("@/utils/tabs", () => ({}));
vi.mock("../trends", () => ({}));

test("picks ten mistakes of the pattern, first those from the games that count most", () => {
    const fork = (ply: number) => moves(1, { ply, error: "missedTactic", motif: "fork" });
    const games = [
        ...repeat(20, (i) => game(fork(i), { key: `bullet${i}`, weight: 0.1 })),
        game([...fork(3), ...moves(1, { ply: 5, error: "positional" }), ...moves(3)], {
            key: "slow",
        }),
    ];
    const picked = pickMistakes(games, (move) => move.motif === "fork");
    expect(picked).toHaveLength(10);
    expect(picked[0]).toEqual({ gameKey: "slow", ply: 3 });
    expect(pickMistakes(games, (move) => move.error === "positional")).toEqual([
        { gameKey: "slow", ply: 5 },
    ]);
});

test("turns saved mistakes into exercises, reading each game once", async () => {
    const mistake = (ply: number, lines: number) => ({
        ply,
        fen: `fen${ply}`,
        move: "g2g4",
        verdict: {},
        phase: "opening",
        lines: Array(lines).fill({}),
        facts: [],
    });
    getGameReview.mockResolvedValue({
        status: "ok",
        data: { mistakes: [mistake(1, 2), mistake(3, 3), mistake(5, 1)] },
    });
    const refs = [3, 1, 5, 7].map((ply) => ({ gameKey: "a", ply }));
    const exercises = await loadExercises(refs);
    // La 5 no guarda cuál era la mejor y la 7 ya no es un error.
    expect(exercises.map(({ fen }) => fen)).toEqual(["fen3", "fen1"]);
    expect(getGameReview).toHaveBeenCalledTimes(1);

    getGameReview.mockResolvedValue({ status: "error", error: "broken" });
    await expect(loadExercises(refs)).rejects.toThrow("broken");
});
