import { expect, test } from "vitest";
import en from "@/translation/en-US.json";
import es from "@/translation/es-ES.json";
// oxlint-disable-next-line import/default -- «?raw» lo resuelve Vite.
import contract from "../contract?raw";

const english: Record<string, string> = en.translation;
const spanish: Record<string, string> = es.translation;

test("the coach speaks Spanish and English", () => {
    const keys = (texts: Record<string, string>) =>
        Object.keys(texts).filter((key) => key.startsWith("Coach."));
    expect(keys(spanish)).toEqual(keys(english));
    for (const key of keys(english)) {
        expect(spanish[key], key).toBeTruthy();
        expect(english[key], key).toBeTruthy();
    }
});

test("every kind of fact has a name", () => {
    const union = /export type FactKind = ([\s\S]*?)export type/.exec(contract)![1];
    const kinds = [...union.matchAll(/type: "(\w+)"/g)].map((match) => match[1]);
    expect(kinds.length).toBeGreaterThan(30);
    for (const kind of kinds) expect(spanish[`Coach.Fact.${kind}`], kind).toBeTruthy();
});
