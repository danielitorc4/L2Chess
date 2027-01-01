import type { NormalMove } from "chessops";
import { parseUci } from "chessops";
import { INITIAL_FEN } from "chessops/fen";
import { useAtomValue } from "jotai";
import { atomWithStorage, createJSONStorage } from "jotai/utils";
import { useContext } from "react";
import useSWR, { type ScopedMutator } from "swr";
import { useStore } from "zustand";
import { commands, type Score } from "@/bindings";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { currentTabAtom } from "@/state/atoms";
import { uciNormalize } from "@/utils/chess";
import { positionFromFen } from "@/utils/chessops";
import { INITIAL_SCORE } from "@/utils/score";
import { getNodeAtPath, type TreeNode } from "@/utils/treeReducer";
import { unwrap } from "@/utils/unwrap";
import type { GameReview, Grade, Highlight, Verdict } from "./contract";

/** Las clases de la revisión: las del análisis y las que se deducen de él. */
export type MoveClass = Grade | Highlight | "excellent" | "book" | "forced" | "miss";

/** Hasta aquí, en puntos de probabilidad de ganar, una jugada es casi la mejor. */
const EXCELLENT_DROP = 2;

/** Lo que aún se considera «no quedar peor»: el umbral de una imprecisión. */
const SAME_CHANCE = 5;

/** El catálogo de aperturas no tiene líneas más largas. */
const BOOK_PLIES = 40;

/** Análisis que corresponde a cada pestaña abierta desde Partidas. */
export const tabReviewsAtom = atomWithStorage<Record<string, string>>(
    "coach-tab-reviews",
    {},
    createJSONStorage(() => sessionStorage),
    { getOnInit: true },
);

/**
 * Una ocasión perdida deja al jugador como estaba antes del fallo del rival. Si
 * queda peor, es un error con su propio nombre.
 */
export function gradeOf(review: GameReview, ply: number): Grade | "miss" {
    const { verdict } = review.moves[ply];
    const missed = review.mistakes.find((mistake) => mistake.ply === ply)?.missedOpportunity;
    if (!missed) return verdict.grade;
    const before = 100 - review.moves[ply - 1].verdict.winChanceBest;
    return verdict.winChancePlayed >= before - SAME_CHANCE ? "miss" : verdict.grade;
}

/** `bookPlies`: jugadas iniciales que están en el catálogo de aperturas. */
export function classifyMove(
    review: GameReview,
    ply: number,
    { bookPlies, legalMoves }: { bookPlies: number; legalMoves: number },
): MoveClass {
    const grade = gradeOf(review, ply);
    // El catálogo también recoge aperturas malas: que tengan nombre no tapa el error.
    if (ply < bookPlies && (grade === "best" || grade === "good")) return "book";
    if (legalMoves === 1) return "forced";
    const { verdict, highlight } = review.moves[ply];
    if (highlight) return highlight;
    return grade === "good" ? verdictClass(verdict) : grade;
}

/** La clase de una jugada que no es de una partida analizada. */
export function verdictClass({ grade, winChanceBest, winChancePlayed }: Verdict): MoveClass {
    const isExcellent = grade === "good" && winChanceBest - winChancePlayed <= EXCELLENT_DROP;
    return isExcellent ? "excellent" : grade;
}

/**
 * Relee los análisis que están en pantalla. Explicar una jugada puede cambiar su
 * clase en las partidas donde aparece, y repetir un análisis, también.
 */
export async function refreshReviews(mutate: ScopedMutator): Promise<void> {
    await mutate((key) => Array.isArray(key) && key[0] === "coach-review");
}

function countLegalMoves(fen: string): number {
    const [position] = positionFromFen(fen);
    if (!position) return 0;
    return [...position.allDests().values()].reduce((count, dests) => count + dests.size(), 0);
}

/** Todo lo anterior a la última posición con nombre es una apertura conocida. */
async function countBookPlies(root: TreeNode): Promise<number> {
    const fens: string[] = [];
    for (let node = root.children[0]; node && fens.length < BOOK_PLIES; node = node.children[0]) {
        fens.push(node.fen);
    }
    const names = await Promise.all(fens.map((fen) => commands.getOpeningFromFen(fen)));
    return names.findLastIndex(({ status }) => status === "ok") + 1;
}

export type ReviewedPosition = {
    /** Desde el punto de vista de las blancas, como en el resto de la app. */
    score: Score | null;
    /** Nula en la posición inicial. */
    moveClass: MoveClass | null;
};

/** Lo que dice el análisis de la posición actual. Nulo fuera de la línea jugada. */
export function reviewedPosition(
    review: GameReview,
    root: TreeNode,
    position: number[],
    bookPlies: number,
): ReviewedPosition | null {
    if (position.length === 0) {
        return { score: root.fen === INITIAL_FEN ? INITIAL_SCORE : null, moveClass: null };
    }
    if (position.some((child) => child !== 0)) return null;
    const ply = position.length - 1;
    const reviewed = review.moves[ply];
    const before = getNodeAtPath(root, position.slice(0, -1));
    const { move } = getNodeAtPath(root, position);
    const [chess] = positionFromFen(before.fen);
    if (!reviewed || !move || !chess) return null;
    // Si se ha cambiado la partida, el análisis ya no vale aquí.
    const played = parseUci(reviewed.move) as NormalMove;
    if (uciNormalize(chess, move) !== uciNormalize(chess, played)) return null;

    const { type, value } = reviewed.score;
    return {
        score: { value: { type, value: chess.turn === "white" ? value : -value }, wdl: null },
        moveClass: classifyMove(review, ply, {
            bookPlies,
            legalMoves: countLegalMoves(before.fen),
        }),
    };
}

/** El análisis de la partida abierta en `tab`, o en la pestaña activa, en la posición que se ve. */
export function useReviewedPosition(tab?: string): ReviewedPosition | null {
    const store = useContext(TreeStateContext)!;
    const root = useStore(store, (s) => s.root);
    const position = useStore(store, (s) => s.position);
    const active = useAtomValue(currentTabAtom)?.value;
    const key = useAtomValue(tabReviewsAtom)[tab ?? active ?? ""];
    const { data: review } = useSWR(key ? ["coach-review", key] : null, async () =>
        unwrap(await commands.getGameReview(key!)),
    );
    const { data: bookPlies } = useSWR(review ? ["coach-book", key] : null, () =>
        countBookPlies(root),
    );
    // Sin las jugadas de libro aún no se sabe la clase: no se enseña una que va a cambiar.
    if (!review || bookPlies === undefined) return null;
    return reviewedPosition(review, root, position, bookPlies);
}
