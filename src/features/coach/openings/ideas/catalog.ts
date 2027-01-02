import { Chess } from "chessops";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { type Card, type Idea, positionKey } from "./card";
import common from "./common.json";

/** Jugadas que comparten varias aperturas, por línea. */
export const COMMON: Record<string, Idea> = common;

export const CARDS = Object.values(
    import.meta.glob<Card>("./cards/*.json", { eager: true, import: "default" }),
);

/**
 * Posición tras cada jugada, desde la que se pida. `replay` haría lo mismo, pero con centenares
 * de fichas se nota lo que tarda en comprobar y copiar cada posición: de eso se ocupan las pruebas.
 */
function keysOf(line: string[], from = line.length - 1): string[] {
    const position = Chess.default();
    return line.flatMap((san, i) => {
        position.play(parseSan(position, san)!);
        return i < from ? [] : [positionKey(makeFen(position.toSetup()))];
    });
}

let index: { ideas: Map<string, Idea>; cards: Map<string, Card> } | undefined;

/** Por posición. Se hace la primera vez que se pide: no retrasa el arranque. */
function positions() {
    if (index) return index;
    const ideas = new Map(
        Object.entries(COMMON).map(([line, idea]) => [keysOf(line.split(" "))[0], idea]),
    );
    const cards = new Map<string, Card>();
    // Donde coinciden, gana la variante: empieza más tarde que su familia.
    for (const card of CARDS.toSorted((a, b) => a.start - b.start)) {
        const main = card.main.split(" ");
        for (const [i, key] of keysOf(main, card.start).entries()) {
            ideas.set(key, card.ideas[i]);
            cards.set(key, card);
        }
        for (const other of card.others) {
            const [key] = keysOf([...main.slice(0, other.at), other.move]);
            ideas.set(key, other);
            cards.set(key, card);
        }
        for (const line of card.also ?? []) cards.set(keysOf(line.split(" "))[0], card);
    }
    index = { ideas, cards };
    return index;
}

/** Idea de la jugada que lleva a la posición. */
export function findIdea(fen: string): Idea | null {
    return positions().ideas.get(positionKey(fen)) ?? null;
}

/** Ficha de la posición o, si no tiene, de la más cercana hacia atrás. */
export function findCard(fens: string[]): Card | null {
    for (const fen of fens.toReversed()) {
        const card = positions().cards.get(positionKey(fen));
        if (card) return card;
    }
    return null;
}
