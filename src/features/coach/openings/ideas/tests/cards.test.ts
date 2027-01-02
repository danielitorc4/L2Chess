import { expect, test } from "vitest";
import type { Idea } from "../card";
import { CARDS, COMMON, findCard, findIdea } from "../catalog";
import { cardLines, checkCard, checkIdea } from "../check";
import evidence from "../evidence.json";
import { replay } from "../card";

const fens = (line: string) => replay(line).map(({ fenAfter }) => fenAfter);

test("every card passes the board checks", () => {
    expect(Object.entries(COMMON).flatMap(([line, idea]) => checkIdea(idea, line))).toEqual([]);
    expect(CARDS.flatMap(checkCard)).toEqual([]);
});

test("the engine and the master games were checked with the current lines", () => {
    const checked: Record<string, { lines: string[] }> = evidence;
    for (const card of CARDS) expect(checked[card.id]?.lines, card.id).toEqual(cardLines(card));
    expect(checked.common.lines).toEqual(Object.keys(COMMON));
});

test("every variation has a complete family card", () => {
    const families = CARDS.filter(({ family }) => !family).map(({ id }) => id);
    for (const { id, family } of CARDS) if (family) expect(families, id).toContain(family);
});

test("the checks reject what is not on the board", () => {
    const check = (idea: Partial<Idea>) =>
        checkIdea({ es: "", en: "", ...idea }, "e4 e5 Nf3 Nc6 Bb5").map((p) => p.split(": ")[1]);
    expect(check({ see: ["Bb5>c6", "Nc6>e5", "Bb5>c6>d7"] })).toEqual([]);
    expect(check({ see: ["Bb5>e5"] })).toEqual(["Bb5>e5 is false"]);
    expect(check({ es: "El [Nd6]", en: "The [Nd6]" })).toEqual(["no Nd6 on the board"]);
    expect(check({ es: "{Qh4}", en: "{Qh4}" })).toEqual([]);
    expect(check({ es: "{Qh3}", en: "{Qh3}" })).toEqual(["Qh3 is not possible"]);
    expect(check({ es: "Ataca el centro", en: "" })).toEqual(["attack without `see`"]);
    expect(check({ es: "El caballo de c6", en: "" })).toEqual(["unmarked"]);
});

test("a position finds its idea and its card, also by transposition", () => {
    expect(findIdea(fens("e4 e5 Nf3 Nc6 Bb5").pop()!)?.see).toContain("Bb5>c6");
    expect(findCard(fens("e4 e5 Nf3 Nc6 Bb5"))?.id).toBe("ruy-lopez");
    expect(findCard(fens("Nf3 Nc6 e4 e5 Bb5"))?.id).toBe("ruy-lopez");
    // Más allá de la ficha vale la última posición conocida; la idea, no.
    expect(findCard(fens("e4 e5 Nf3 Nc6 Bb5 h5 a3"))?.id).toBe("ruy-lopez");
    expect(findIdea(fens("e4 e5 Nf3 Nc6 Bb5 h5 a3").pop()!)).toBeNull();
    expect(findCard(fens("e4 e5"))).toBeNull();
    // La variante gana a su familia, y fuera de ella vuelve la familia.
    expect(findCard(fens("e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6"))?.id).toBe("najdorf");
    expect(findCard(fens("e4 c5 Nf3 d6"))?.id).toBe("sicilian");
});
