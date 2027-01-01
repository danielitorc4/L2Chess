import { Box } from "@mantine/core";
import { type NormalMove, parseSquare } from "chessops";
import { chessgroundDests, chessgroundMove } from "chessops/compat";
import { useAtomValue } from "jotai";
import { useContext } from "react";
import { useStore } from "zustand";
import { Chessground } from "@/chessground/Chessground";
import PromotionModal from "@/components/boards/PromotionModal";
import { usePendingPromotion } from "@/components/boards/usePendingPromotion";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { moveHighlightAtom, showCoordinatesAtom, showDestsAtom } from "@/state/atoms";
import boardClasses from "@/styles/Chessboard.module.css";
import { positionFromFen } from "@/utils/chessops";
import type { Side } from "../contract";
import { useBoardPreview } from "../preview";

/** Una jugada que se está comprobando: se ve en el tablero, pero aún no es definitiva. */
export type Trying = { fen: string; move: NormalMove };

export function MistakeBoard({
  orientation,
  trying,
  onMove,
}: {
  orientation: Side;
  trying: Trying | null;
  /** Nulo cuando no se puede mover. */
  onMove: ((move: NormalMove) => void) | null;
}) {
  const store = useContext(TreeStateContext)!;
  const node = useStore(store, (s) => s.currentNode());
  const preview = useBoardPreview(node.fen);
  const moveHighlight = useAtomValue(moveHighlightAtom);
  const showDests = useAtomValue(showDestsAtom);
  const showCoordinates = useAtomValue(showCoordinatesAtom);
  const [pendingMove, setPendingMove] = usePendingPromotion(node.fen);

  const [position] = positionFromFen(node.fen);
  const turn = position?.turn ?? "white";
  const fen = trying?.fen ?? preview?.position?.fen ?? node.fen;
  const [shown] = positionFromFen(fen);
  const move = trying?.move ?? node.move;
  const lastMove =
    !trying && preview?.position
      ? preview.position.lastMove
      : move
        ? chessgroundMove(move)
        : undefined;

  const handleMove = (orig: string, dest: string) => {
    const move: NormalMove = { from: parseSquare(orig)!, to: parseSquare(dest)! };
    const promotes = position?.board.get(move.from)?.role === "pawn" && /[18]$/.test(dest);
    if (promotes) setPendingMove(move);
    else onMove?.(move);
  };

  return (
    <Box className={boardClasses.chessboard}>
      <PromotionModal
        pendingMove={pendingMove}
        cancelMove={() => setPendingMove(null)}
        confirmMove={(promotion) => {
          if (pendingMove) onMove?.({ ...pendingMove, promotion });
          setPendingMove(null);
        }}
        turn={turn}
        orientation={orientation}
      />
      <Chessground
        animation={{ enabled: true }}
        coordinates={showCoordinates !== "no"}
        coordinatesOnSquares={showCoordinates === "all"}
        orientation={orientation}
        drawable={{ enabled: true, visible: true, autoShapes: preview?.shapes ?? [] }}
        movable={{
          free: false,
          color: onMove ? turn : undefined,
          dests: onMove && position ? chessgroundDests(position) : new Map(),
          showDests,
          events: { after: handleMove },
        }}
        lastMove={moveHighlight ? lastMove : undefined}
        turnColor={shown?.turn ?? turn}
        fen={fen}
        check={moveHighlight && shown?.isCheck()}
      />
    </Box>
  );
}
