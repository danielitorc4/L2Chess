import { useTranslation } from "react-i18next";
import type { Language } from "../../contract";
import { coachLanguage } from "../../explain";
import { localizeSan } from "../../lines";
import es from "./es.json";

// El catálogo de En Croissant solo trae los nombres en inglés, que siguen siendo la clave en
// `coach.db` y en las tendencias. Se traducen al enseñarlos, a partir de las piezas que se repiten:
// «Dutch Variation» es «variante» más «Dutch», en femenino. `es.json` da los adjetivos como
// `clásic@` o `inglés|inglesa`, y las frases que no siguen la regla.

type Gender = "m" | "f";

const WORDS: Record<string, string> = es.words;
const PHRASES: Record<string, string> = es.phrases;

const HEADS: Record<string, [name: string, gender: Gender]> = {
    Attack: ["ataque", "m"],
    Counterattack: ["contraataque", "m"],
    Countergambit: ["contragambito", "m"],
    Defense: ["defensa", "f"],
    Formation: ["formación", "f"],
    Gambit: ["gambito", "m"],
    Game: ["apertura", "f"],
    Hybrid: ["híbrido", "m"],
    Invitation: ["invitación", "f"],
    Line: ["línea", "f"],
    Opening: ["apertura", "f"],
    Sacrifice: ["sacrificio", "m"],
    System: ["sistema", "m"],
    Trap: ["trampa", "f"],
    Variation: ["variante", "f"],
};

const ENDINGS: Record<string, string> = {
    Accepted: "aceptad@",
    Declined: "rehusad@",
    Deferred: "diferid@",
    Reversed: "invertid@",
};

const SMALL_WORDS = new Set(["a", "de", "del", "el", "en", "la", "las", "los", "y"]);

function inflect(word: string, gender: Gender): string {
    const [masculine, feminine = masculine] = word.split("|");
    return (gender === "m" ? masculine : feminine).replaceAll("@", gender === "m" ? "o" : "a");
}

function capitalize(text: string): string {
    return text && text[0].toUpperCase() + text.slice(1);
}

/** Lo que acompaña a «variante» o «gambito». En castellano, los adjetivos pasan detrás. */
function qualifier(words: string[], gender: Gender): string {
    if (words.length === 0) return "";
    for (let length = words.length; length > 0; length--) {
        const known = WORDS[words.slice(0, length).join(" ")];
        if (!known) continue;
        const translated = inflect(known, gender)
            .split(" ")
            .map((word) => (SMALL_WORDS.has(word) ? word : capitalize(word)))
            .join(" ");
        return `${qualifier(words.slice(length), gender)} ${translated}`.trim();
    }
    const name = moveOrName(words[0]).replace(/'s?$/, "");
    return `${name} ${qualifier(words.slice(1), gender)}`.trim();
}

/** Solo las jugadas: en los nombres propios, las mayúsculas no son piezas. */
function moveOrName(word: string): string {
    return /^[KQRBN][a-h1-8]?x?[a-h][1-8]$/.test(word) ? localizeSan(word, "es") : word;
}

function translatePart(part: string): string {
    if (PHRASES[part]) return PHRASES[part];
    if (part.startsWith("with ")) {
        const moves = part.slice(5).replace(".. ", "...").split(" and ");
        return `con ${moves.map(translatePart).join(" y ")}`;
    }
    const words = part.split(" ");
    const last = words[words.length - 1];
    const before = words.slice(0, -1);
    const ending = before.length > 0 && ENDINGS[last];
    if (ending) {
        const gender = HEADS[before[before.length - 1]]?.[1] ?? "f";
        return `${translatePart(before.join(" "))} ${inflect(ending, gender)}`;
    }
    if (HEADS[last]) {
        const [head, gender] = HEADS[last];
        return `${head} ${qualifier(before, gender)}`.trim();
    }
    // «Exchange» a secas es la variante del cambio; un nombre propio se queda como está.
    const isName = !words.some((word) => WORDS[word]) && !WORDS[part];
    return isName ? qualifier(words, "f") : `variante ${qualifier(words, "f")}`;
}

/** El nombre del catálogo, tal como se enseña en el idioma de la app. */
export function openingName(name: string, language: Language): string {
    if (language === "en") return name;
    const [family, ...variations] = name.split(/(?<=[:,]) /);
    const translate = (part: string) =>
        /[:,]$/.test(part)
            ? translatePart(part.slice(0, -1)) + part.slice(-1)
            : translatePart(part);
    return [capitalize(translate(family)), ...variations.map(translate)].join(" ");
}

/** Traduce nombres del catálogo al idioma de la app. */
export function useOpeningName(): (name: string) => string {
    const { i18n } = useTranslation();
    const language = coachLanguage(i18n.language);
    return (name) => openingName(name, language);
}

const MAX_MATCHES = 15;

function plain(text: string): string {
    return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Los nombres en castellano que tienen todas las palabras, de más corto a más largo. */
export function matchOpenings<T extends { name: string }>(openings: T[], query: string): T[] {
    const words = plain(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    return openings
        .map((opening) => ({ ...opening, name: openingName(opening.name, "es") }))
        .filter(({ name }) => words.every((word) => plain(name).includes(word)))
        .sort((a, b) => a.name.length - b.name.length)
        .slice(0, MAX_MATCHES);
}
