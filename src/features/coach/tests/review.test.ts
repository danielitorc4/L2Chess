import { expect, test, vi } from "vitest";
import { createTreeStore } from "@/state/store/tree";
import type { GameReview, Grade, Mistake, ReviewedMove } from "../contract";
import { classifyMove, gradeOf, reviewedPosition, verdictClass } from "../review";

vi.mock("@/bindings", () => ({ commands: {}, events: {} }));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("@/state/atoms", async () => {
    const { atom } = await import("jotai");
    return { currentTabAtom: atom(undefined) };
});

const move = (
    ply: number,
    uci: string,
    grade: Grade,
    winChanceBest: number,
    winChancePlayed: number,
    value = 0,
): ReviewedMove => ({
    ply,
    move: uci,
    best: uci,
    verdict: { grade, winChanceBest, winChancePlayed },
    score: { type: "cp", value },
    highlight: null,
});

const makeReview = (moves: ReviewedMove[], missed: number[] = []): GameReview => ({
    key: "k",
    player: "white",
    opening: null,
    assisted: false,
    engine: "Stockfish",
    moves,
    mistakes: missed.map((ply) => ({ ply, missedOpportunity: true }) as Mistake),
});

const classify = (review: GameReview, ply: number, bookPlies = 0, legalMoves = 20) =>
    classifyMove(review, ply, { bookPlies, legalMoves });

test("names each class of move", () => {
    const review = makeReview([
        move(0, "e2e4", "best", 53, 53),
        move(1, "e7e5", "good", 47, 45),
        move(2, "g1f3", "good", 55, 51),
        move(3, "b8c6", "blunder", 49, 10),
    ]);
    expect([0, 1, 2, 3].map((ply) => classify(review, ply))).toEqual([
        "best",
        "excellent",
        "good",
        "blunder",
    ]);
    expect(classify(review, 1, 2)).toBe("book");
    // Una apertura con nombre también puede ser un error.
    expect(classify(review, 3, 4)).toBe("blunder");
    review.moves[2].highlight = "brilliant";
    expect(classify(review, 2)).toBe("brilliant");
    review.moves[2].highlight = null;
    expect(classify(review, 2, 2)).toBe("good");
    expect(classify(review, 3, 0, 1)).toBe("forced");
});

test("uses the same names for a move outside a reviewed game", () => {
    const named = (grade: Grade, winChancePlayed: number) =>
        verdictClass({ grade, winChanceBest: 54, winChancePlayed });
    expect([named("best", 54), named("good", 53), named("good", 50), named("blunder", 9)]).toEqual([
        "best",
        "excellent",
        "good",
        "blunder",
    ]);
});

test("a miss only wastes the rival's mistake; ending up worse keeps its grade", () => {
    // El jugador estaba al 50 % y el rival le regala un 90 %.
    const after = (played: number) =>
        makeReview(
            [move(0, "e7e5", "blunder", 50, 10), move(1, "g1f3", "blunder", 90, played)],
            [1],
        );
    expect(gradeOf(after(50), 1)).toBe("miss");
    expect(gradeOf(after(20), 1)).toBe("blunder");
});

test("gives White's score on the played line, and nothing outside it", () => {
    const tree = createTreeStore();
    for (const san of ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "O-O"]) {
        tree.getState().makeMove({ payload: san });
    }
    const moves = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "e1g1"].map((uci, ply) =>
        move(ply, uci, "best", 50, 50, 30),
    );
    const { root } = tree.getState();
    const at = (position: number[]) => reviewedPosition(makeReview(moves), root, position, 0);

    expect(at([0])?.score?.value.value).toBe(30);
    expect(at([0, 0])?.score?.value.value).toBe(-30);
    // El enroque puede venir escrito como e1h1 en la partida y e1g1 en el análisis.
    expect(at(Array(7).fill(0))?.moveClass).toBe("best");
    expect(at([])).toMatchObject({ moveClass: null, score: { value: { type: "cp" } } });

    moves[1] = move(1, "c7c5", "best", 50, 50);
    expect(at([0, 0])).toBeNull();
    expect(at([0, 1])).toBeNull();
});
