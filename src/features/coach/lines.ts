import type { DrawShape } from "@lichess-org/chessground/draw";
import { type Move, parseUci, type SquareName } from "chessops";
import { chessgroundMove } from "chessops/compat";
import { makeFen } from "chessops/fen";
import { makeSanAndPlay } from "chessops/san";
import { positionFromFen } from "@/utils/chessops";
import type { EngineLine, Explanation, Fact, Language, PieceAt } from "./contract";

export type LineMove = {
    /** Notación inglesa, como en el resto de la app. */
    san: string;
    /** `9.` o `9...`. */
    number: string;
    isWhite: boolean;
    fenAfter: string;
    squares: SquareName[];
};

/** Jugada que se puede enseñar en el tablero: `ply` cuenta desde 1, como en `Evidence`. */
export type LineRef = { line: number; ply: number };

export type TextPart = { text: string; ref?: LineRef };

/** Reproduce una línea. Si el motor diera una jugada imposible, se queda en la anterior. */
export function replayLine(fen: string, line: EngineLine): LineMove[] {
    const [position] = positionFromFen(fen);
    if (!position) return [];
    const moves: LineMove[] = [];
    for (const uci of line.moves) {
        const move: Move | undefined = parseUci(uci);
        if (!move || !position.isLegal(move)) break;
        const isWhite = position.turn === "white";
        const number = `${position.fullmoves}${isWhite ? "." : "..."}`;
        const squares = chessgroundMove(move);
        const san = makeSanAndPlay(position, move);
        moves.push({ san, number, isWhite, fenAfter: makeFen(position.toSetup()), squares });
    }
    return moves;
}

const SPANISH_LETTERS: Record<string, string> = { K: "R", Q: "D", R: "T", B: "A", N: "C" };

export function localizeSan(san: string, language: Language): string {
    return language === "es" ? san.replace(/[KQRBN]/g, (letter) => SPANISH_LETTERS[letter]) : san;
}

/**
 * Separa las jugadas que cita una frase, para poder enseñarlas en el tablero.
 * Solo cuenta como jugada la que lleva número y está en una línea, y las que la
 * siguen: así «tu alfil de d3» no se confunde con la jugada d3.
 */
export function splitMoves(text: string, lines: LineMove[][], language: Language): TextPart[] {
    const parts: TextPart[] = [];
    let plain = "";
    let next: LineRef | undefined;
    for (const token of text.split(/(\s+)/)) {
        if (/^\s*$/.test(token)) {
            plain += token;
            continue;
        }
        const [, number, san, rest] = /^(\d+\.(?:\.\.)?)?(.*?)([,.;:]*)$/.exec(token)!;
        const isMove = ({ line, ply }: LineRef) =>
            lines[line]?.[ply - 1] !== undefined &&
            localizeSan(lines[line][ply - 1].san, language) === san &&
            (!number || lines[line][ply - 1].number === number);
        let ref = next && isMove(next) ? next : undefined;
        if (!ref && number) {
            ref = lines
                .flatMap((moves, line) => moves.map((_, index) => ({ line, ply: index + 1 })))
                .find(isMove);
        }
        if (!ref) {
            plain += token;
            next = undefined;
            continue;
        }
        if (plain) parts.push({ text: plain });
        parts.push({ text: token.slice(0, token.length - rest.length), ref });
        plain = rest;
        next = rest ? undefined : { line: ref.line, ply: ref.ply + 1 };
    }
    if (plain) parts.push({ text: plain });
    return parts;
}

function asList<T>(value: T | T[] | undefined): T[] {
    if (value === undefined) return [];
    return Array.isArray(value) ? value : [value];
}

/** Casillas de un hecho, en el orden en que las da el contrato y sin repetir. */
export function factSquares(fact: Fact): SquareName[] {
    const found = new Set<string>();
    for (const value of Object.values(fact.kind)) {
        for (const item of asList<unknown>(value)) {
            if (typeof item === "string" && /^[a-h][1-8]$/.test(item)) found.add(item);
            if (item && typeof item === "object" && "square" in item) {
                found.add((item as PieceAt).square);
            }
        }
    }
    return [...found] as SquareName[];
}

/** Flechas de ataque de un hecho; si no ataca nada, rodea sus casillas. */
export function factShapes(fact: Fact, explanation: Explanation): DrawShape[] {
    const mover = explanation.request.fen.split(" ")[1] === "b" ? "black" : "white";
    const brush = fact.favors === mover ? "green" : "red";
    const kind = fact.kind as unknown as Partial<Record<string, PieceAt | PieceAt[]>>;
    const attackers = asList(kind.attacker ?? kind.attackers);
    const targets = asList(
        kind.targets ?? kind.target ?? kind.pinned ?? (kind.attackers && (kind.piece ?? kind.king)),
    );
    if (attackers.length > 0 && targets.length > 0) {
        return attackers.flatMap((from) =>
            targets.map((to) => ({
                orig: from.square as SquareName,
                dest: to.square as SquareName,
                brush,
            })),
        );
    }
    return factSquares(fact).map((orig) => ({ orig, brush }));
}
