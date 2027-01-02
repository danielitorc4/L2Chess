import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import classes from "./coach.module.css";
import type { CoachScore, StoredExplanation } from "./contract";
import { GradeMark } from "./GradeMark";
import type { CoachMode } from "./layout";
import { factSquares, type LineMove, type LineRef, splitMoves } from "./lines";
import { MoveChip, useMoveText } from "./MoveChip";
import { ReportButton } from "./reports/ReportButton";
import type { MoveClass } from "./review";

const SIMPLE_PLIES = 6;
const EXPERT_PLIES = 10;

export type ShowPosition = (ref: LineRef, factId?: string) => void;

/** Evaluación de quien mueve. El signo menos es el tipográfico, del ancho de las cifras. */
export function formatCoachScore(score: CoachScore): string {
  const sign = score.value < 0 ? "−" : "+";
  const value = Math.abs(score.value);
  if (score.type === "mate") return `${sign}M${value}`;
  return `${value === 0 ? "" : sign}${(value / 100).toFixed(2)}`;
}

function WinChance({ best, played }: { best: number; played: number }) {
  const { t } = useTranslation();
  const from = Math.round(best);
  const to = Math.round(played);
  return (
    <div className={classes.win}>
      <div className={classes.winLabel}>
        <span>{t("Coach.WinChance")}</span>
        <span>
          {from > to && `${from} % → `}
          <b>{to} %</b>
        </span>
      </div>
      <div className={classes.track} aria-hidden>
        <i className={classes.now} style={{ width: `${to}%` }} />
        <i className={classes.lost} style={{ width: `${Math.max(0, from - to)}%` }} />
      </div>
    </div>
  );
}

function Line({
  line,
  moves,
  limit,
  label,
  score,
  active,
  language,
  onShow,
}: {
  line: number;
  moves: LineMove[];
  limit: number;
  label?: string;
  score?: CoachScore;
  active: LineRef | null;
  language: StoredExplanation["explanation"]["request"]["language"];
  onShow: ShowPosition;
}) {
  return (
    <div className={classes.line}>
      {label && <h3 className={classes.lineLabel}>{label}</h3>}
      <div className={classes.lineMoves}>
        {score && <b className={classes.score}>{formatCoachScore(score)}</b>}
        {moves.slice(0, limit).map((move, index) => (
          <MoveChip
            // La posición en la línea identifica a la jugada.
            key={index}
            move={move}
            number={index === 0 || move.isWhite}
            language={language}
            active={active?.line === line && active.ply === index + 1}
            onClick={() => onShow({ line, ply: index + 1 })}
          />
        ))}
      </div>
    </div>
  );
}

export function ExplanationView({
  result,
  moveClass,
  lines,
  mode,
  idea,
  active,
  onShow,
  onDoubtful,
}: {
  result: StoredExplanation;
  /** La misma que enseña el tablero. */
  moveClass: MoveClass;
  /** `explanation.lines`, ya reproducidas. */
  lines: LineMove[][];
  mode: CoachMode;
  /** La idea de la jugada, si es de una apertura con ficha. */
  idea?: ReactNode;
  active: LineRef | null;
  onShow: ShowPosition;
  onDoubtful: (doubtful: boolean) => void;
}) {
  const { t } = useTranslation();
  const { explanation, reasonFound, doubtful } = result;
  const { verdict, facts, sentences, writer, request } = explanation;
  const moveText = useMoveText(request.language);
  const played = lines[0]?.[0];
  const expert = mode === "expert";
  const common = {
    limit: expert ? EXPERT_PLIES : SIMPLE_PLIES,
    active,
    language: request.language,
    onShow,
  };

  // `lines[1]` es la mejor jugada solo si la consultada no lo era.
  const isBest = verdict.grade === "best";
  const secondLine = lines[1]?.length > 0 && (
    <Line
      key="second"
      line={1}
      moves={lines[1]}
      label={t(
        `Coach.Line.${isBest ? "Second" : verdict.grade === "good" ? "Alternative" : "Best"}`,
      )}
      score={explanation.lines[1].score}
      {...common}
    />
  );
  const playedLine = (expert || isBest || !reasonFound || !lines[1]) && lines[0]?.length > 0 && (
    <Line
      key="played"
      line={0}
      moves={lines[0]}
      label={t("Coach.Line.Played")}
      score={explanation.lines[0].score}
      {...common}
    />
  );

  return (
    <>
      <header className={classes.verdict}>
        <GradeMark grade={moveClass} size="34px" />
        <div>
          <h2>{t(`Coach.Grade.${moveClass}`)}</h2>
          {played && (
            <p>
              {played.number}
              {moveText(played.san)}
            </p>
          )}
        </div>
      </header>
      <WinChance best={verdict.winChanceBest} played={verdict.winChancePlayed} />

      {idea}

      {reasonFound ? (
        <p className={classes.text}>
          {sentences.map((sentence, index) => (
            <span key={index}>
              {index > 0 && " "}
              {splitMoves(sentence.text, lines, request.language).map((part, i) => {
                const { ref } = part;
                if (!ref) return part.text;
                const move = lines[ref.line][ref.ply - 1];
                return (
                  <MoveChip
                    key={i}
                    move={move}
                    number={/^\d/.test(part.text)}
                    language={request.language}
                    active={active?.line === ref.line && active.ply === ref.ply}
                    onClick={() => onShow(ref)}
                  />
                );
              })}
            </span>
          ))}
        </p>
      ) : (
        <div className={classes.noReason}>
          <h3>{t("Coach.NoReason.Title")}</h3>
          <p>{t("Coach.NoReason.Text")}</p>
        </div>
      )}

      {isBest ? [playedLine, secondLine] : [secondLine, playedLine]}

      {expert && lines.length > 2 && (
        <section className={classes.block}>
          <h3>
            {t("Coach.Line.Others")}
            <small>{t("Coach.Depth", { depth: explanation.lines[2].depth })}</small>
          </h3>
          {lines.slice(2).map((moves, index) => (
            <Line
              key={index}
              line={index + 2}
              moves={moves}
              score={explanation.lines[index + 2].score}
              {...common}
            />
          ))}
        </section>
      )}

      {expert && facts.length > 0 && (
        <section className={classes.block}>
          <h3>
            {t("Coach.Facts")}
            <small>{facts.length}</small>
          </h3>
          <ul className={classes.facts}>
            {facts.map((fact) => (
              <li key={fact.id}>
                <button
                  type="button"
                  disabled={fact.evidence.ply > (lines[fact.evidence.line]?.length ?? 0)}
                  onClick={() => onShow(fact.evidence, fact.id)}
                >
                  <span>{t(`Coach.Fact.${fact.kind.type}`)}</span>
                  <span className={classes.squares}>{factSquares(fact).join(" ")}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className={classes.source}>
        <span>
          {writer.type === "model"
            ? t("Coach.Source.Model", { name: writer.name })
            : t("Coach.Source.Rules")}
        </span>
        {reasonFound && (
          <ReportButton
            subject={{
              kind: "explanation",
              ...request,
              text: sentences.map((sentence) => sentence.text).join(" "),
              grade: verdict.grade,
              lines: explanation.lines,
            }}
            reported={doubtful}
            onReported={onDoubtful}
          />
        )}
      </footer>
    </>
  );
}
