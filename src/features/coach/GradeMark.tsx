import { IconCheck } from "@tabler/icons-react";
import cx from "clsx";
import type { Grade } from "./contract";
import classes from "./coach.module.css";

const SYMBOLS: Partial<Record<Grade, string>> = { inaccuracy: "?!", mistake: "?", blunder: "??" };

/** Marca de color de una jugada. El texto que la acompaña dice lo mismo, así que es decorativa. */
export function GradeMark({ grade, size = 32 }: { grade: Grade; size?: number }) {
  const symbol = SYMBOLS[grade];
  return (
    <span
      aria-hidden
      className={cx(classes.mark, classes[symbol ? grade : "best"])}
      style={{ width: size, height: size, fontSize: size * 0.5 }}
    >
      {symbol ?? <IconCheck size={size * 0.62} stroke={3} />}
    </span>
  );
}
