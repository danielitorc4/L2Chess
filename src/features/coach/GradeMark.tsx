import {
  IconArrowBigRightFilled,
  IconBookFilled,
  IconCheck,
  IconStarFilled,
  IconThumbUpFilled,
  IconX,
} from "@tabler/icons-react";
import cx from "clsx";
import type { ReactNode } from "react";
import classes from "./coach.module.css";
import type { MoveClass } from "./review";

const ICON = { size: "64%" };

const SYMBOLS: Record<MoveClass, ReactNode> = {
  brilliant: "!!",
  great: "!",
  best: <IconStarFilled {...ICON} />,
  excellent: <IconThumbUpFilled {...ICON} />,
  good: <IconCheck {...ICON} stroke={4} />,
  book: <IconBookFilled {...ICON} />,
  forced: <IconArrowBigRightFilled {...ICON} />,
  inaccuracy: "?!",
  mistake: "?",
  miss: <IconX {...ICON} stroke={4} />,
  blunder: "??",
};

/** Marca de color de una jugada. El texto que la acompaña dice lo mismo, así que es decorativa. */
export function GradeMark({ grade, size = "32px" }: { grade: MoveClass; size?: string }) {
  return (
    <span
      aria-hidden
      className={cx(classes.mark, classes[grade])}
      style={{ width: size, height: size, fontSize: `calc(${size} * 0.56)` }}
    >
      {SYMBOLS[grade]}
    </span>
  );
}
