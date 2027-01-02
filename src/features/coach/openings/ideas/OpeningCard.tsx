import { Button } from "@mantine/core";
import { IconArrowBackUp } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { makeBoardFen } from "chessops/fen";
import { useAtom } from "jotai";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BOOKS, editionFor } from "../../books/catalog";
import { coachLanguage } from "../../explain";
import { MoveChip } from "../../MoveChip";
import { type BoardPreview, boardPreviewAtom } from "../../preview";
import { type Card, replay } from "./card";
import { CardText } from "./CardText";
import { findCard } from "./catalog";
import evidence from "./evidence.json";
import classes from "./openings.module.css";

const checked: Record<string, { maneuvers: number[] } | undefined> = evidence;

/** Lo que la ficha enseña en el tablero: qué línea y por qué jugada va. */
type Shown = { id: string; ply: number };

/** Ficha de la apertura. `fens` va de la raíz a la posición actual; sin ficha no enseña nada. */
export function OpeningCard({ fens }: { fens: string[] }) {
  const card = findCard(fens);
  return card && <CardView key={card.id} card={card} nodeFen={fens[fens.length - 1]} />;
}

function CardView({ card, nodeFen }: { card: Card; nodeFen: string }) {
  const { t, i18n } = useTranslation();
  const language = coachLanguage(i18n.language);
  const [preview, setPreview] = useAtom(boardPreviewAtom);
  const [last, setLast] = useState<Shown | null>(null);
  // Al cambiar de jugada en la partida, el tablero deja de enseñar la línea.
  const shown = preview?.nodeFen === nodeFen && preview.position ? last : null;
  useEffect(() => () => setPreview(null), [setPreview]);

  const show = (id: string, position: NonNullable<BoardPreview["position"]>) => {
    setLast({ id, ply: position.ref.ply });
    setPreview({ nodeFen, position, shapes: [] });
  };
  const back = shown && (
    <Button
      size="compact-xs"
      variant="default"
      leftSection={<IconArrowBackUp size="0.875rem" />}
      onClick={() => setPreview(null)}
    >
      {t("Coach.Preview.Back")}
    </Button>
  );
  const line = (id: string, moves: string, from: number) => (
    <CardLine
      line={moves}
      from={from}
      shown={shown?.id === id ? shown.ply : null}
      onShow={(position) => show(id, position)}
    >
      {shown?.id === id && back}
    </CardLine>
  );
  const text = (content: Card["idea"]) => <CardText text={content} language={language} />;
  const books = BOOKS.filter(({ opening }) => opening !== undefined && opening === card.book);

  return (
    <article className={classes.card}>
      <p className={classes.lead}>{text(card.idea)}</p>

      <section>
        <h3>{t("Coach.Opening.Plans")}</h3>
        <dl>
          {(["white", "black"] as const).map((side) => (
            <div key={side}>
              <dt>{t(`Coach.Opening.Side.${side}`)}</dt>
              <dd>{text(card.plans[side])}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <h3>{t("Coach.Opening.Structure")}</h3>
        <p>{text(card.structure)}</p>
        <div className={classes.line}>
          <Button
            size="compact-sm"
            variant="light"
            onClick={() =>
              show("structure", { ref: { line: 0, ply: 0 }, fen: pawnsOnly(card.structure.line) })
            }
          >
            {t("Coach.Opening.ShowStructure")}
          </Button>
          {shown?.id === "structure" && back}
        </div>
      </section>

      <section>
        <h3>{t("Coach.Opening.Maneuvers")}</h3>
        <ul>
          {card.maneuvers.map((maneuver, i) => (
            <li key={maneuver.line}>
              <p>{text(maneuver)}</p>
              {line(`maneuver-${i}`, maneuver.line, maneuver.from)}
              {checked[card.id] && (
                <small>
                  {t("Coach.Opening.MasterGames", { count: checked[card.id]!.maneuvers[i] })}
                </small>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>{t("Coach.Opening.Traps")}</h3>
        <ul>
          {card.traps.map((trap, i) => (
            <li key={trap.line}>
              <p>{text(trap)}</p>
              {line(`trap-${i}`, trap.line, card.start)}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>{t("Coach.Opening.Mistake")}</h3>
        <p>{text(card.mistake)}</p>
        {line("mistake", card.mistake.line, card.start)}
      </section>

      <section>
        <h3>{t("Coach.Opening.Endgame")}</h3>
        <p>{text(card.endgame)}</p>
      </section>

      {books.length > 0 && (
        <section>
          <h3>{t("Coach.Opening.Books")}</h3>
          <p>
            {books.map((book) => editionFor(book, language).title).join(" · ")}.{" "}
            <Link to="/library">{t("Coach.Opening.Library")}</Link>
          </p>
        </section>
      )}

      <footer>{t("Coach.Opening.Source")}</footer>
    </article>
  );
}

function CardLine({
  line,
  from,
  shown,
  onShow,
  children,
}: {
  line: string;
  /** Cuántas jugadas del principio no se escriben. */
  from: number;
  shown: number | null;
  onShow: (position: NonNullable<BoardPreview["position"]>) => void;
  children: ReactNode;
}) {
  const { i18n } = useTranslation();
  const moves = useMemo(() => replay(line), [line]);
  return (
    <div className={classes.line}>
      {moves.slice(from).map((move, i) => (
        <MoveChip
          // La posición en la línea identifica a la jugada.
          key={i}
          move={move}
          number={i === 0 || move.isWhite}
          language={coachLanguage(i18n.language)}
          active={shown === from + i + 1}
          onClick={() =>
            onShow({
              ref: { line: 0, ply: from + i + 1 },
              fen: move.fenAfter,
              lastMove: move.squares,
            })
          }
        />
      ))}
      {children}
    </div>
  );
}

/** La estructura se ve mejor sin piezas. */
function pawnsOnly(line: string): string {
  const { board } = replay(line).pop()!.after;
  const position = board.clone();
  for (const square of board.occupied.diff(board.pawn)) position.take(square);
  return `${makeBoardFen(position)} w - - 0 1`;
}
