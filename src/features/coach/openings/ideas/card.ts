import {
    attacks,
    Chess,
    type Color,
    makeUci,
    type Move,
    parseSquare,
    type SquareName,
} from "chessops";
import { chessgroundMove } from "chessops/compat";
import { makeFen } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";
import type { Opening } from "../../books/catalog";
import type { Language } from "../../contract";
import type { LineMove } from "../../lines";

/**
 * Texto en los dos idiomas. Las piezas van como `[Bb5]` y las jugadas como
 * `{Bb5}`: así se escriben en cada idioma y se pueden comprobar en el tablero.
 */
export type Text = Record<Language, string>;

export type Idea = Text & {
    /** Ataques que nombra el texto: `Bb5>c6`; `Bg5>f6>d8` si hay una pieza en medio. */
    see?: string[];
};

/** Las líneas son jugadas en notación inglesa desde la posición inicial. */
export type Card = {
    id: string;
    side: Color;
    name: Text;
    /** Ficha de su familia. Una variante solo lleva lo que cambia respecto a ella. */
    family?: string;
    book?: Opening;
    main: string;
    /** Jugadas de `main` anteriores a la apertura; su idea está en `common.json`. */
    start: number;
    /** Otros órdenes de jugadas que llevan a esta apertura. */
    also?: string[];
    /** Una por jugada de `main` desde `start`. */
    ideas: Idea[];
    /** Otras jugadas habituales; `at` es cuántas jugadas de `main` la preceden. */
    others: (Idea & { at: number; move: string })[];
    idea: Text;
    plans: Record<Color, Text>;
    structure?: Text & { line: string };
    /** Las jugadas de `by` posteriores a `from` son la maniobra. */
    maneuvers?: (Text & { line: string; from: number; by: Color })[];
    /** `error` es el número de la jugada que pierde, contando desde 1. */
    traps?: (Text & { line: string; error: number })[];
    mistake: Text & { line: string; error: number };
    endgame?: Text;
};

export type CardMove = LineMove & { move: Move; uci: string; before: Chess; after: Chess };

/** Reproduce una línea. Falla con una jugada imposible: las fichas vienen comprobadas. */
export function replay(line: string): CardMove[] {
    const position = Chess.default();
    return line.split(" ").map((san) => {
        const move = parseSan(position, san);
        if (!move || makeSan(position, move) !== san) throw new Error(`${san} in ${line}`);
        const before = position.clone();
        const isWhite = position.turn === "white";
        const number = `${position.fullmoves}${isWhite ? "." : "..."}`;
        position.play(move);
        return {
            san,
            number,
            isWhite,
            fenAfter: makeFen(position.toSetup()),
            squares: chessgroundMove(move),
            move,
            uci: makeUci(move),
            before,
            after: position.clone(),
        };
    });
}

/** Posición sin contadores ni captura al paso, para que valgan las transposiciones. */
export function positionKey(fen: string): string {
    return fen.split(" ").slice(0, 3).join(" ");
}

/** Flecha de un ataque de `see`; nulo si en la posición no existe. */
export function attackArrow(position: Chess, attack: string): [SquareName, SquareName] | null {
    const [from, ...path] = attack.split(">");
    const origin = parseSquare(from.slice(-2));
    const piece = origin === undefined ? undefined : position.board.get(origin);
    const letter = from.length === 3 ? from[0] : "P";
    const letters = { pawn: "P", knight: "N", bishop: "B", rook: "R", queen: "Q", king: "K" };
    if (origin === undefined || !piece || letters[piece.role] !== letter) return null;
    let occupied = position.board.occupied;
    for (const name of path) {
        const square = parseSquare(name);
        if (square === undefined || !attacks(piece, origin, occupied).has(square)) return null;
        occupied = occupied.without(square);
    }
    return [from.slice(-2) as SquareName, path[path.length - 1] as SquareName];
}
