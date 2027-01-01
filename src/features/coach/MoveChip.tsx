import cx from "clsx";
import { useAtomValue } from "jotai";
import { moveNotationTypeAtom } from "@/state/atoms";
import { addPieceSymbol } from "@/utils/annotation";
import classes from "./coach.module.css";
import type { Language } from "./contract";
import { type LineMove, localizeSan } from "./lines";

/** Jugada escrita según el ajuste de notación: figuras o letras del idioma. */
export function useMoveText(language: Language) {
  const notation = useAtomValue(moveNotationTypeAtom);
  return (san: string) =>
    notation === "symbols" ? addPieceSymbol(san) : localizeSan(san, language);
}

export function MoveChip({
  move,
  number,
  language,
  active,
  onClick,
}: {
  move: LineMove;
  number: boolean;
  language: Language;
  active: boolean;
  onClick: () => void;
}) {
  const moveText = useMoveText(language);
  return (
    <button
      type="button"
      className={cx(classes.move, active && classes.active)}
      aria-pressed={active}
      onClick={onClick}
    >
      {number && move.number}
      {moveText(move.san)}
    </button>
  );
}
