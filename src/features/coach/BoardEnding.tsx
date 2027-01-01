import { IconClock, IconCrown, IconFlagFilled } from "@tabler/icons-react";
import type { Color } from "chessops";
import cx from "clsx";
import { useAtomValue } from "jotai";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { pieceAnimationAtom } from "@/state/atoms";
import { positionFromFen, squareToCoordinates } from "@/utils/chessops";
import classes from "./BoardEnding.module.css";
import { type Ending, useEnding } from "./ending";
import "./coach.tokens.css";

const ICON = { size: "68%" };

const LOSER_BADGES: Record<string, ReactNode> = {
  checkmate: "#",
  resignation: <IconFlagFilled {...ICON} />,
  timeout: <IconClock {...ICON} stroke={2.5} />,
};

/** El final de la partida sobre el tablero: el rey que tiembla, las marcas y un rótulo que se retira. */
export function BoardEnding({ orientation }: { orientation: Color }) {
  const end = useEnding();
  // Con otra posición u otro final, la animación empieza de nuevo.
  const key = end && [end.fen, JSON.stringify(end.ending)].join("|");
  return end && <EndingMarks key={key} {...end} orientation={orientation} />;
}

function EndingMarks({
  ending,
  fen,
  orientation,
}: {
  ending: Ending;
  fen: string;
  orientation: Color;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const animated = useAtomValue(pieceAnimationAtom) !== "none";
  const [position] = positionFromFen(fen);
  const winner = ending.type === "draw" ? null : ending.winner;
  const shakes = ending.type === "checkmate" || ending.type === "resignation";

  // Las piezas son de chessground: se mueven desde los estilos, con datos puestos en el tablero.
  useLayoutEffect(() => {
    const board = ref.current?.parentElement;
    const [position] = positionFromFen(fen);
    if (!board || !position) return;
    const names: string[] = [];
    for (const color of ["white", "black"] as const) {
      const king = position.board.kingOf(color);
      if (king === undefined) continue;
      const { file, rank } = squareToCoordinates(king, orientation);
      // Chessground coloca cada pieza desplazándola desde la esquina superior
      // izquierda; el giro tiene que hacerse sobre la casilla del rey.
      const name = `--${color}-king`;
      board.style.setProperty(name, `${(file - 0.5) * 100}% ${(8.5 - rank) * 100}%`);
      names.push(name);
    }
    board.dataset.ending = ending.type;
    if (shakes) board.dataset.shaken = winner === "white" ? "black" : "white";
    if (animated) board.dataset.animated = "";
    return () => {
      for (const name of names) board.style.removeProperty(name);
      delete board.dataset.ending;
      delete board.dataset.shaken;
      delete board.dataset.animated;
    };
  }, [fen, orientation, ending.type, shakes, winner, animated]);

  if (!position) return null;

  const winText = winner && t(`Coach.Ending.${winner}`);
  const title = ending.type === "win" ? winText : t(`Coach.Ending.${ending.type}`);
  const detail =
    ending.type === "draw"
      ? ending.reason && t(`Coach.Ending.draw.${ending.reason}`)
      : ending.type !== "win" && winText;

  return (
    <div ref={ref} className={classes.ending}>
      {(["white", "black"] as const).map((color) => {
        const king = position.board.kingOf(color);
        const badge =
          winner === null ? (
            "½"
          ) : color === winner ? (
            <IconCrown {...ICON} stroke={2.5} />
          ) : (
            LOSER_BADGES[ending.type]
          );
        if (king === undefined || !badge) return null;
        const { file, rank } = squareToCoordinates(king, orientation);
        const tone = winner === null ? classes.draw : color === winner ? classes.won : classes.lost;
        return (
          <div
            key={color}
            aria-hidden
            className={cx(classes.square, tone)}
            style={{ left: `${(file - 1) * 12.5}%`, bottom: `${(rank - 1) * 12.5}%` }}
          >
            <span className={classes.badge}>{badge}</span>
          </div>
        );
      })}
      <div role="status" className={classes.label}>
        <b>{title}</b>
        {detail && <span>{detail}</span>}
      </div>
    </div>
  );
}
