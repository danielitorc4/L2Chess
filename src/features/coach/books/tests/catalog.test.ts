import { expect, test } from "vitest";
import es from "@/translation/es-ES.json";
import { BOOKS, outdatedSince } from "../catalog";

const spanish: Record<string, string> = es.translation;
const book = (id: string) => BOOKS.find((candidate) => candidate.id === id)!;

function validIsbn(isbn: string) {
    const sum = [...isbn].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
    return /^97[89]\d{10}$/.test(isbn) && sum % 10 === 0;
}

test("every reference can be checked", () => {
    expect(new Set(BOOKS.map(({ id }) => id)).size).toBe(BOOKS.length);
    const isbns = BOOKS.flatMap(({ editions }) => editions.flatMap(({ isbn }) => isbn ?? []));
    expect(isbns.filter((isbn) => !validIsbn(isbn))).toEqual([]);
    expect(new Set(isbns).size).toBe(isbns.length);
    for (const { id, authors, editions } of BOOKS) {
        expect(editions.length, id).toBeGreaterThan(0);
        for (const { title, source } of authors)
            if (title && title !== "champion" && title !== "elite")
                expect(source, id).toMatch(/^https:/);
        for (const { source } of editions) expect(source, id).toMatch(/^https:/);
    }
});

test("editions link to European shops", () => {
    const shops = [
        "blackwells.co.uk",
        "books-express.ro",
        "casadellibro.com",
        "chesscul.com",
        "foyles.co.uk",
        "iberlibro.com",
        "newinchess.com",
        "planetadelibros.com",
        "polifemo.com",
        "schachversand.de",
        "tiendaajedrezescacimat.es",
    ];
    const paid = BOOKS.flatMap(({ editions }) => editions).filter(({ free }) => !free);
    const hosts = paid.map(({ source }) => new URL(source).hostname.replace(/^www\./, ""));
    expect(hosts.filter((host) => !shops.includes(host))).toEqual([]);
});

test("topics, openings and titles have a name", () => {
    for (const { topics, opening, authors } of BOOKS) {
        for (const topic of topics) expect(spanish[`Coach.Library.Topic.${topic}`]).toBeTruthy();
        if (opening) expect(spanish[`Coach.Library.Opening.${opening}`]).toBeTruthy();
        for (const { title } of authors)
            if (title) expect(spanish[`Coach.Library.Title.${title}`]).toBeTruthy();
    }
});

test("only opening books more than ten years old get the age notice", () => {
    const today = new Date(2027, 0, 1);
    expect(outdatedSince(book("play-the-french"), today)).toBe(2012);
    expect(outdatedSince(book("slow-italian"), new Date(2026, 11, 31))).toBeNull();
    expect(outdatedSince(book("killer-colle-zukertort"), today)).toBeNull();
    expect(outdatedSince(book("fundamental-chess-endings"), today)).toBeNull();
    // La traducción es de 2012, pero la teoría es la del original.
    expect(outdatedSince(book("ruy-lopez-move-by-move"), today)).toBe(2011);
});
