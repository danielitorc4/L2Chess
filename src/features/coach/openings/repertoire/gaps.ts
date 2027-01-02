import { Chess } from "chessops";
import { INITIAL_FEN, makeFen, parseFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import type { Level, Side } from "../../contract";
import { positionKey } from "../stats";
import type { Played, PlayedMove } from "./played";

/** Hasta qué jugada se prepara cada nivel. */
export const DEPTHS: Record<Level, number> = { beginner: 6, intermediate: 10, advanced: 15 };

/** Parte de las partidas en las que se quiere tener respuesta. */
export const GOAL = 0.95;

/** Partidas de 10 minutos con la misma jugada para darla por sabida. */
const SETTLED = 2;
/** Una jugada que hace menos veces es una excepción, no su respuesta. */
const USUAL = 0.25;
/** Lo que sale en menos de una partida de cada cien no merece estudio. */
export const MIN_REACH = 0.01;
/** Con menos partidas propias, lo que juegan los rivales es casualidad. */
const MIN_FACED = 5;

/** Una jugada del rival y la parte de las veces que la hace. */
export type Reply = { san: string; share: number };

export type Gap = {
    /** La posición, sin contadores. */
    position: string;
    fen: string;
    /** Las jugadas que llevan a ella desde la inicial. */
    line: string[];
    /** Parte de las partidas con ese color en las que aparece. */
    reach: number;
    /** Lo que ha jugado ahí, de más a menos. */
    played: PlayedMove[];
    /** Su respuesta habitual, si el análisis la da por error. */
    error: PlayedMove | null;
};

export type Coverage = {
    /** De más a menos frecuente. */
    gaps: Gap[];
    /** Parte de las partidas en las que tiene respuesta, sin contar las posiciones raras. */
    covered: number;
};

type Node = { fen: string; line: string[]; reach: number };

/**
 * Recorre lo que juega el usuario y las respuestas del rival, a la vez por todas
 * las líneas: así, las que llegan a la misma posición por otro orden se juntan.
 * `chosen` son las respuestas elegidas, por posición, y mandan sobre lo jugado.
 */
export async function findGaps({
    side,
    depth,
    played,
    chosen,
    repliesTo,
}: {
    side: Side;
    /** Cuántas jugadas suyas se miran. */
    depth: number;
    played: Played;
    chosen: Map<string, string>;
    /** Vacío si no hay datos bastantes. */
    repliesTo: (fen: string) => Promise<Reply[]>;
}): Promise<Coverage> {
    const gaps: Gap[] = [];
    let prepared = 0;
    let level = new Map<string, Node>([
        [positionKey(INITIAL_FEN), { fen: INITIAL_FEN, line: [], reach: 1 }],
    ]);
    const plies = 2 * depth - (side === "white" ? 1 : 0);
    for (let ply = 0; ply < plies; ply++) {
        const next = new Map<string, Node>();
        const mine = (ply % 2 === 0) === (side === "white");
        for (const [position, node] of level) {
            if (node.reach < MIN_REACH) continue;
            const follow = ({ san, share }: Reply) => advance(next, node, san, share);
            if (!mine) {
                const replies = await repliesTo(node.fen);
                // Hasta aquí llegan los datos: más allá no se sabe si falta algo.
                if (replies.length === 0) prepared += node.reach;
                else replies.forEach(follow);
                continue;
            }
            const answer = chosen.get(position);
            if (answer) {
                follow({ san: answer, share: 1 });
                continue;
            }
            const all = (played.moves.get(position) ?? []).toSorted((a, b) => b.weight - a.weight);
            const gap = { position, ...node, played: all };
            const answers = usualMoves(all);
            if (answers.length === 0) gaps.push({ ...gap, error: null });
            for (const { move, share } of answers) {
                if (move.isError) gaps.push({ ...gap, reach: node.reach * share, error: move });
                else follow({ san: move.san, share });
            }
        }
        level = next;
    }
    for (const { reach } of level.values()) if (reach >= MIN_REACH) prepared += reach;
    // Un error poco frecuente dentro de una posición habitual también es raro.
    const shown = gaps.filter(({ reach }) => reach >= MIN_REACH).sort((a, b) => b.reach - a.reach);
    const missing = shown.reduce((total, { reach }) => total + reach, 0);
    return { gaps: shown, covered: missing === 0 ? 1 : prepared / (prepared + missing) };
}

/** Las jugadas que domina en una posición. Puede ser más de una: variar no es un hueco. */
function usualMoves(moves: PlayedMove[]): { move: PlayedMove; share: number }[] {
    const total = moves.reduce((sum, { weight }) => sum + weight, 0);
    const usual = moves.filter(({ weight }) => weight >= SETTLED && weight >= USUAL * total);
    const practised = usual.reduce((sum, { weight }) => sum + weight, 0);
    return usual.map((move) => ({ move, share: move.weight / practised }));
}

function advance(next: Map<string, Node>, node: Node, san: string, share: number) {
    const fen = fenAfter(node.fen, san);
    if (!fen) return;
    const key = positionKey(fen);
    const reach = node.reach * share;
    const known = next.get(key);
    next.set(key, {
        fen,
        // Se enseña el orden de jugadas más frecuente.
        line: known && known.reach >= reach ? known.line : [...node.line, san],
        reach: reach + (known?.reach ?? 0),
    });
}

export function fenAfter(fen: string, san: string): string | null {
    const position = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const move = parseSan(position, san);
    if (!move) return null;
    position.play(move);
    return makeFen(position.toSetup());
}

/** Lo que le han respondido los rivales en sus propias partidas. Lo suelto no cuenta. */
export function facedReplies({ moves }: Played, fen: string): Reply[] {
    const faced = moves.get(positionKey(fen)) ?? [];
    const total = faced.reduce((sum, { weight }) => sum + weight, 0);
    if (total < MIN_FACED) return [];
    return faced
        .filter(({ weight }) => weight >= SETTLED)
        .map(({ san, weight }) => ({ san, share: weight / total }));
}
