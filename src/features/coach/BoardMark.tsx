import type { Color, Square } from "chessops";
import { useTranslation } from "react-i18next";
import { squareToCoordinates } from "@/utils/chessops";
import classes from "./coach.module.css";
import "./coach.tokens.css";
import { GradeMark } from "./GradeMark";
import type { MoveClass } from "./review";

/** La clase de la jugada, en la esquina de la pieza movida. */
export function BoardMark({
  square,
  orientation,
  moveClass,
}: {
  square: Square;
  orientation: Color;
  moveClass: MoveClass;
}) {
  const { t } = useTranslation();
  const { file, rank } = squareToCoordinates(square, orientation);
  return (
    <div
      role="img"
      aria-label={t(`Coach.Grade.${moveClass}`)}
      className={classes.boardMark}
      style={{ left: `${(file - 1) * 12.5}%`, bottom: `${(rank - 1) * 12.5}%` }}
    >
      <GradeMark grade={moveClass} size="38cqw" />
    </div>
  );
}
