import type { Chess } from "chessops";
import { makeSan, parseSan } from "chessops/san";
import { attackArrow, type Card, type CardMove, type Idea, replay, type Text } from "./card";

// «Ataca», «defiende» y parecidos tienen que estar en `see`.
const ATTACK = {
    es: /\b(atac|defiend|defend|defens(?!a\b)|clava|amenaz|presion|control|protege|apunta|vigila)/i,
    en: /\b(attack|defend|pins?\b|pinned|threat|pressur|control|protect|guard|hits?\b|aims?\b)/i,
};
// Piezas y jugadas escritas fuera de sus marcas, que nadie comprobaría.
const UNMARKED = {
    es: /\b(peón|caballo|alfil|torre|dama|rey) (de|en) [a-h][1-8]\b|\b[RDTAC]x?[a-h][1-8]\b/i,
    en: /\b(pawn|knight|bishop|rook|queen|king) (on|at) [a-h][1-8]\b|\b[KQRBN]x?[a-h][1-8]\b/,
};

function marks(text: string) {
    return {
        pieces: [...text.matchAll(/\[(.*?)\]/g)].map((match) => match[1]),
        moves: [...text.matchAll(/\{(.*?)\}/g)].map((match) => match[1]),
    };
}

function isLegal(position: Chess, san: string): boolean {
    const other = position.clone();
    other.turn = position.turn === "white" ? "black" : "white";
    other.epSquare = undefined;
    return [position, other].some((side) => {
        const move = parseSan(side, san);
        return (
            move !== undefined &&
            makeSan(side, move).replace(/[+#]$/, "") === san.replace(/[+#]$/, "")
        );
    });
}

/** Contrasta un texto con las posiciones de las que puede hablar. */
function checkText(text: Text, positions: Chess[], played: CardMove[]): string[] {
    const problems: string[] = [];
    const [es, en] = [marks(text.es), marks(text.en)];
    for (const kind of ["pieces", "moves"] as const)
        if (es[kind].toSorted().join() !== en[kind].toSorted().join())
            problems.push(`${kind} differ: ${es[kind].join()} / ${en[kind].join()}`);
    for (const piece of es.pieces)
        if (!positions.some((position) => attackArrow(position, piece)))
            problems.push(`no ${piece} on the board`);
    for (const san of es.moves)
        if (!played.some((move) => move.san === san) && !positions.some((p) => isLegal(p, san)))
            problems.push(`${san} is not possible`);
    for (const language of ["es", "en"] as const) {
        const unmarked = UNMARKED[language].exec(text[language].replace(/\{.*?\}|\[.*?\]/g, ""));
        if (unmarked) problems.push(`unmarked: ${unmarked[0]}`);
    }
    return problems;
}

/** `known` son las jugadas de la ficha: un plan puede necesitar varias jugadas para ser posible. */
export function checkIdea(idea: Idea, line: string, known: CardMove[] = []): string[] {
    const moves = replay(line);
    const { after } = moves[moves.length - 1];
    const problems = checkText(idea, [after], [...moves, ...known]);
    for (const attack of idea.see ?? [])
        if (!attackArrow(after, attack)) problems.push(`${attack} is false`);
    if (!idea.see?.length && (ATTACK.es.test(idea.es) || ATTACK.en.test(idea.en)))
        problems.push("attack without `see`");
    return problems.map((problem) => `${line}: ${problem}`);
}

export const prefix = (line: string, plies: number) => line.split(" ").slice(0, plies).join(" ");

/** Todas las líneas de una ficha. */
export function cardLines(card: Card): string[] {
    return [
        card.main,
        ...card.others.map(({ at, move }) => `${prefix(card.main, at)} ${move}`),
        ...(card.structure ? [card.structure.line] : []),
        ...(card.maneuvers ?? []).map(({ line }) => line),
        ...(card.traps ?? []).map(({ line }) => line),
        card.mistake.line,
    ];
}

/** Legalidad, variante y afirmaciones. El motor y los maestros van en `scripts/openings-evidence.test.ts`. */
export function checkCard(card: Card): string[] {
    const main = replay(card.main);
    const all = cardLines(card).flatMap(replay);
    const positions = all.map(({ after }) => after);
    const problems: string[] = [];
    if (card.ideas.length !== main.length - card.start) problems.push("one idea per move");
    // Una variante puede dejarse apartados: los da la ficha de su familia.
    const complete =
        card.structure && card.endgame && card.maneuvers?.length === 3 && card.traps?.length === 2;
    if (!card.family && !complete) problems.push("incomplete without a family");
    card.ideas.forEach((idea, i) =>
        problems.push(...checkIdea(idea, prefix(card.main, card.start + i + 1), all)),
    );
    for (const other of card.others)
        problems.push(...checkIdea(other, `${prefix(card.main, other.at)} ${other.move}`, all));

    const own = new Set(
        [prefix(card.main, card.start + 1), ...(card.also ?? [])].map(
            (line) => replay(line).pop()!.fenAfter.split(" ")[0],
        ),
    );
    for (const line of cardLines(card))
        if (!replay(line).some(({ fenAfter }) => own.has(fenAfter.split(" ")[0])))
            problems.push(`another opening: ${line}`);

    for (const text of [
        card.idea,
        card.plans.white,
        card.plans.black,
        card.structure,
        card.endgame,
    ])
        if (text) problems.push(...checkText(text, positions, all));
    for (const text of [...(card.maneuvers ?? []), ...(card.traps ?? []), card.mistake]) {
        const moves = replay(text.line);
        const seen = moves.flatMap(({ before, after }) => [before, after]);
        problems.push(...checkText(text, seen, moves).map((p) => `${text.line}: ${p}`));
    }
    return problems.map((problem) => `${card.id}: ${problem}`);
}
