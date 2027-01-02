import { type Card, type Idea, positionKey, replay } from "./card";
import { prefix } from "./check";
import common from "./common.json";

/** Jugadas que comparten varias aperturas, por línea. */
export const COMMON: Record<string, Idea> = common;

export const CARDS = Object.values(
    import.meta.glob<Card>("./cards/*.json", { eager: true, import: "default" }),
);

const keyOf = (line: string) => positionKey(replay(line).pop()!.fenAfter);

let index: { ideas: Map<string, Idea>; cards: Map<string, Card> } | undefined;

/** Por posición. Se hace la primera vez que se pide: no retrasa el arranque. */
function positions() {
    if (index) return index;
    const ideas = new Map(Object.entries(COMMON).map(([line, idea]) => [keyOf(line), idea]));
    const cards = new Map<string, Card>();
    // Donde coinciden, gana la variante: empieza más tarde que su familia.
    for (const card of CARDS.toSorted((a, b) => a.start - b.start)) {
        replay(card.main)
            .slice(card.start)
            .forEach(({ fenAfter }, i) => {
                ideas.set(positionKey(fenAfter), card.ideas[i]);
                cards.set(positionKey(fenAfter), card);
            });
        for (const other of card.others) {
            const key = keyOf(`${prefix(card.main, other.at)} ${other.move}`);
            ideas.set(key, other);
            cards.set(key, card);
        }
        for (const line of card.also ?? []) cards.set(keyOf(line), card);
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
