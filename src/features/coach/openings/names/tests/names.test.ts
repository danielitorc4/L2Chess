import { expect, test } from "vitest";
import es from "../es.json";
import { matchOpenings, openingName } from "../names";

const FILES = import.meta.glob<string>("/src-tauri/data/[a-e].tsv", {
    query: "?raw",
    import: "default",
    eager: true,
});
const CATALOG = Object.values(FILES).flatMap((file) =>
    file
        .trim()
        .split("\n")
        .slice(1)
        .map((line) => line.split("\t")[1]),
);

test.each([
    ["Philidor Defense", "Defensa Philidor"],
    ["Ruy Lopez: Closed, Breyer Defense", "Apertura Española: variante Cerrada, defensa Breyer"],
    [
        "Sicilian Defense: Najdorf Variation, English Attack",
        "Defensa Siciliana: variante Najdorf, ataque Inglés",
    ],
    ["King's Gambit Accepted: Muzio Gambit", "Gambito de Rey aceptado: gambito Muzio"],
    [
        "Queen's Gambit Declined: Exchange Variation",
        "Gambito de Dama rehusado: variante del Cambio",
    ],
    ["King's Indian Attack", "Ataque Indio de Rey"],
    ["Old Indian Defense", "Defensa India Antigua"],
    ["Caro-Kann Defense: Accelerated Panov Attack", "Defensa Caro-Kann: ataque Panov Acelerado"],
    ["Polish Opening, with d5", "Apertura Polaca, con d5"],
    ["King's Knight Opening", "Apertura del Caballo de Rey"],
    ["Starting Position", "Posición inicial"],
    ["Fischer Random 518", "Fischer Random 518"],
    ["", ""],
])("%s", (name, expected) => {
    expect(openingName(name, "es")).toBe(expected);
    expect(openingName(name, "en")).toBe(name);
});

test("moves use Spanish letters, and the capitals of a name do not", () => {
    expect(openingName("Sicilian Defense: with Nge2", "es")).toBe("Defensa Siciliana: con Cge2");
    expect(openingName("X Defense: Kan Variation", "es")).toContain("variante Kan");
});

test("no name of the catalogue keeps English words", () => {
    // Si una fusión con En Croissant trae nombres nuevos, aquí salen los que faltan en `es.json`.
    const english =
        /\b(Variation|Defense|Attack|Gambit|Countergambit|Game|Opening|Line|System|Accepted|Declined|Deferred|Reversed|Accelerated|Delayed|Classical|Modern|Exchange|Advance|Old|Open|Closed|Symmetrical|Pawns?|Knights?|Bishops?|Queen|King|Queenside|Kingside|with|and|the)\b|@|\||'s\b/i;
    expect(CATALOG.length).toBeGreaterThan(3000);
    expect(
        CATALOG.map((name) => openingName(name, "es")).filter((name) => english.test(name)),
    ).toEqual([]);
});

test("every entry of the dictionary is used", () => {
    const text = [...CATALOG, "Starting Position", "Empty Board"].join("\n");
    const unused = [...Object.keys(es.words), ...Object.keys(es.phrases)].filter(
        (key) => !text.includes(key),
    );
    expect(unused).toEqual([]);
});

test("the search finds Spanish names without accents and in any order", () => {
    const openings = [...new Set(CATALOG)].map((name) => ({ name, fen: name }));
    expect(matchOpenings(openings, "espanola")[0]).toEqual({
        name: "Apertura Española",
        fen: "Ruy Lopez",
    });
    expect(matchOpenings(openings, "dragon siciliana")[0].name).toContain("Dragón");
    expect(matchOpenings(openings, " ")).toEqual([]);
});
