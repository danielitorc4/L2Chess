import type { DrawShape } from "@lichess-org/chessground/draw";
import type { SquareName } from "chessops";
import { atom, useAtomValue } from "jotai";
import type { LineRef } from "./lines";

/** Lo que el panel Explicar enseña en el tablero, sin tocar el árbol de jugadas. */
export type BoardPreview = {
    /** Posición de la partida sobre la que se pidió. En otra, no se enseña. */
    nodeFen: string;
    /** Nulo cuando solo se añaden flechas a la posición de la partida. */
    position: { ref: LineRef; fen: string; lastMove?: SquareName[] } | null;
    shapes: DrawShape[];
};

export const boardPreviewAtom = atom<BoardPreview | null>(null);

export function useBoardPreview(nodeFen: string): BoardPreview | null {
    const preview = useAtomValue(boardPreviewAtom);
    return preview?.nodeFen === nodeFen ? preview : null;
}
