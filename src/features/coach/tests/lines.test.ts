import { describe, expect, test } from "vitest";
import type { Explanation, Fact } from "../contract";
import { factShapes, replayLine, splitMoves } from "../lines";
import colleEn from "./fixtures/colle-en.json";
import colleEs from "./fixtures/colle-es.json";

// Respuestas de verdad de `Coach::explain` a 9.h3 en el sistema Colle.
const spanish = colleEs as unknown as Explanation;
const english = colleEn as unknown as Explanation;
const replay = (explanation: Explanation) =>
    explanation.lines.map((line) => replayLine(explanation.request.fen, line));

describe("replayLine", () => {
    test("numbers the moves and keeps every position", () => {
        const [played] = replay(spanish);
        expect(played.slice(0, 4).map((move) => move.number + move.san)).toEqual([
            "9.h3",
            "9...e4",
            "10.Bc2",
            "10...exf3",
        ]);
        expect(played[1].squares).toEqual(["e5", "e4"]);
        expect(played[1].fenAfter).toBe(
            "r1bq1rk1/pp3ppp/2nb1n2/2pp4/3Pp3/2PBPN1P/PP1N1PP1/R1BQR1K1 w - - 0 10",
        );
    });

    test("understands castling", () => {
        const fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
        const moves = replayLine(fen, {
            moves: ["e1g1", "e8c8"],
            score: { type: "cp", value: 0 },
            depth: 1,
        });
        expect(moves.map((move) => move.san)).toEqual(["O-O", "O-O-O"]);
    });

    test("stops at an impossible move", () => {
        const line = { ...spanish.lines[0], moves: ["h2h3", "a1a8", "d3c2"] };
        expect(replayLine(spanish.request.fen, line)).toHaveLength(1);
    });
});

describe("splitMoves", () => {
    const refs = (explanation: Explanation) =>
        explanation.sentences.map((sentence) =>
            splitMoves(sentence.text, replay(explanation), explanation.request.language)
                .filter((part) => part.ref)
                .map(({ text, ref }) => [text, ref!.line, ref!.ply]),
        );

    test("links the moves of a Spanish text, not the squares it names", () => {
        expect(refs(spanish)).toEqual([
            [
                ["9.h3", 0, 1],
                ["9...e4", 0, 2],
            ],
            [
                ["10.Ac2", 0, 3],
                ["exf3", 0, 4],
                ["11.Cxf3", 0, 5],
            ],
            [["9.dxe5", 1, 1]],
        ]);
    });

    test("links the moves of an English text", () => {
        expect(refs(english)[1].map(([text]) => text)).toEqual([
            "10.Bb1",
            "exf3",
            "11.e4",
            "Nxe4",
            "12.Nxe4",
            "dxe4",
            "13.Bxe4",
        ]);
    });

    test("never changes the text", () => {
        for (const explanation of [spanish, english]) {
            for (const { text } of explanation.sentences) {
                const parts = splitMoves(text, replay(explanation), explanation.request.language);
                expect(parts.map((part) => part.text).join("")).toBe(text);
            }
        }
    });
});

describe("factShapes", () => {
    test("draws the fork against the mover in red", () => {
        expect(factShapes(spanish.facts[0], spanish)).toEqual([
            { orig: "e4", dest: "d3", brush: "red" },
            { orig: "e4", dest: "f3", brush: "red" },
        ]);
    });

    test("circles the squares of a fact that attacks nothing", () => {
        const fact: Fact = {
            id: "f1",
            kind: {
                type: "passedPawn",
                pawn: { side: "white", role: "pawn", square: "d5" },
            },
            favors: "white",
            weight: 1,
            evidence: { line: 0, ply: 0 },
        };
        expect(factShapes(fact, spanish)).toEqual([{ orig: "d5", brush: "green" }]);
    });
});
