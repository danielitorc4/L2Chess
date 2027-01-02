import { Chess, type Color, makeSquare } from "chessops";
import { INITIAL_FEN, makeFen } from "chessops/fen";
import { parsePgn } from "chessops/pgn";
import { makeSan, parseSan } from "chessops/san";
import type { Side } from "../../contract";
import type { ImportedGame } from "../../games";
import { gameWeight } from "../../games/pace";
import { positionKey } from "../stats";

/** Hasta dónde llega el repertorio más largo que se puede pedir, en jugadas. */
export const MAX_DEPTH = 15;

export type PlayedMove = {
    san: string;
    /** Partidas, y lo que pesan según su tiempo. */
    games: number;
    weight: number;
    /** Algún análisis la da por error. En la misma posición, lo es siempre. */
    isError: boolean;
};

/** Lo que ha pasado en las partidas del usuario con un color. */
export type Played = {
    /** Una de 10 minutos pesa 1. */
    weight: number;
    /** Por posición, las jugadas del que mueve, sea él o el rival. */
    moves: Map<string, PlayedMove[]>;
    /** Partidas en las que tuvo una pieza en una casilla con esos mismos peones propios. */
    setups: Map<string, number>;
};

/** Partidas que se leen seguidas sin dejar paso a la interfaz. */
const CHUNK = 25;

/** `errors`: por partida, las jugadas que su análisis da por error. */
export async function readPlayed(
    games: ImportedGame[],
    errors: Map<string, Set<number>>,
): Promise<Record<Side, Played>> {
    const empty = (): Played => ({ weight: 0, moves: new Map(), setups: new Map() });
    const played = { white: empty(), black: empty() };
    for (const [i, imported] of games.entries()) {
        if (i % CHUNK === CHUNK - 1) await new Promise((resolve) => setTimeout(resolve));
        const { game, player, review } = imported;
        const startsElsewhere = game.fen && game.fen !== INITIAL_FEN;
        // Con ayuda, las jugadas no dicen qué sabe.
        const assisted = review.type === "reviewed" && review.summary.assisted;
        if (!player || startsElsewhere || assisted) continue;
        addGame(played[player], imported, player, errors.get(imported.key));
    }
    return played;
}

function addGame(
    played: Played,
    { game }: ImportedGame,
    player: Side,
    errors: Set<number> | undefined,
) {
    const weight = gameWeight(game.time_control);
    played.weight += weight;
    const position = Chess.default();
    const setups = new Set<string>();
    let ply = 0;
    for (const { san } of parsePgn(game.moves).at(0)?.moves.mainline() ?? []) {
        const move = ply < 2 * MAX_DEPTH ? parseSan(position, san) : undefined;
        if (!move) break;
        const key = positionKey(makeFen(position.toSetup()));
        const mine = position.turn === player;
        const name = makeSan(position, move);
        const known = played.moves.get(key) ?? [];
        played.moves.set(key, known);
        let entry = known.find((other) => other.san === name);
        if (!entry) {
            entry = { san: name, games: 0, weight: 0, isError: false };
            known.push(entry);
        }
        entry.games += 1;
        entry.weight += weight;
        entry.isError ||= mine && (errors?.has(ply) ?? false);
        position.play(move);
        if (mine) for (const setup of setupsOf(position, player)) setups.add(setup);
        ply += 1;
    }
    for (const setup of setups) played.setups.set(setup, (played.setups.get(setup) ?? 0) + 1);
}

function pawnsOf(position: Chess, color: Color): string {
    return [...position.board.pieces(color, "pawn")].map(makeSquare).join("");
}

function setupsOf(position: Chess, color: Color): string[] {
    const pawns = pawnsOf(position, color);
    const pieces = [...position.board[color].diff(position.board.pawn)];
    return [
        pawns,
        ...pieces.map((square) => `${pawns}|${position.board.getRole(square)}${square}`),
    ];
}

/** El esquema que deja una jugada: los peones y, si no la hace un peón, dónde queda la pieza. */
export function setupAfter(position: Chess, san: string): string | null {
    const move = parseSan(position, san);
    if (!move) return null;
    const color = position.turn;
    const after = position.clone();
    after.play(move);
    const pawns = pawnsOf(after, color);
    if (after.board.pieces(color, "pawn").has(move.to)) return pawns;
    // En el enroque, chessops anota como destino la torre.
    const castled = san.startsWith("O-O") ? after.board.kingOf(color) : undefined;
    const square = castled ?? move.to;
    return `${pawns}|${after.board.getRole(square)}${square}`;
}
