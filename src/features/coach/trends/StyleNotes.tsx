import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Exercise } from "../contract";
import { coachLanguage } from "../explain";
import { useMoveText } from "../MoveChip";
import { loadExercises, pickMistakes, useOpenPuzzles } from "./practice";
import { type Comparison, EARLY_MOVE, findStyle, QUEENS_MOVE } from "./style";
import { type Belongs, MIN_ERRORS, type TrendGame, type Trends, type Weigh } from "./trends";
import classes from "./TrendsPanel.module.css";

/** Algo que se repite en sus errores. */
export type Pattern = {
  text: string;
  /** Las jugadas de las que salen los ejercicios. */
  belongs: Belongs;
  /** Tema de Lichess con el que practicarlo, si hay uno que corresponda. */
  puzzles?: { theme: string; name: string };
};

/** Lo que dicen sus partidas de cómo juega. Cada frase lleva los datos de los que sale. */
export function StyleNotes({
  games,
  weigh,
  trends,
  findings,
  onPractise,
}: {
  games: TrendGame[];
  weigh: Weigh;
  trends: Trends;
  findings: Pattern[];
  /** Falta si no hay motor con el que comprobar las respuestas. */
  onPractise?: (exercises: Exercise[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const style = useMemo(() => findStyle(games, weigh), [games, weigh]);

  const percent = (share: number) => Math.round(100 * share);
  const perHundred = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const values = ({ own, rival }: Comparison) => ({ own: percent(own), rival: percent(rival) });
  const errorValues = ({ own, rival }: Comparison) => ({
    own: perHundred.format(100 * own),
    rival: perHundred.format(100 * rival),
  });
  const { castling, clock, conversion, afterOpening, highlights } = style;

  const habits: string[] = style.firstMoves.map(({ against, san, share }) =>
    against === null
      ? t("Coach.Style.FirstMove", { move: moveText(san), share: percent(share) })
      : t("Coach.Style.Reply", {
          against: moveText(against),
          move: moveText(san),
          share: percent(share),
        }),
  );
  if (castling) {
    const data = { ...values(castling), move: EARLY_MOVE };
    if (castling.clear === "more") habits.push(t("Coach.Style.CastlingSooner", data));
    else if (castling.clear === "less") habits.push(t("Coach.Style.CastlingLater", data));
    else habits.push(t("Coach.Style.Castling", data));
  }
  if (style.shortCastling !== null) {
    habits.push(t("Coach.Style.ShortCastling", { share: percent(style.shortCastling) }));
  }
  if (clock) {
    const data = { ...values(clock), move: EARLY_MOVE };
    if (clock.clear === "more") habits.push(t("Coach.Style.Faster", data));
    else if (clock.clear === "less") habits.push(t("Coach.Style.Slower", data));
    else habits.push(t("Coach.Style.Clock", data));
  }
  if (style.queensOff !== null) {
    habits.push(t("Coach.Style.QueensOff", { share: percent(style.queensOff), move: QUEENS_MOVE }));
  }
  if (style.endgames !== null) {
    habits.push(t("Coach.Style.Endgames", { share: percent(style.endgames) }));
  }
  if (highlights.own + highlights.rival > 0) habits.push(t("Coach.Style.Highlights", highlights));

  const strengths: string[] = [];
  const patterns = [...findings];
  for (const { phase, comparison } of style.errors) {
    const data = { where: t(`Coach.Phase.${phase}`), ...errorValues(comparison) };
    if (comparison.clear === "less") strengths.push(t("Coach.Style.FewerErrors", data));
    if (comparison.clear === "more") {
      // Si ya destaca frente al resto de la partida, es el mismo patrón.
      const same = patterns.findIndex(({ puzzles }) => puzzles?.theme === phase);
      const known = patterns[same];
      if (known) {
        patterns[same] = { ...known, text: `${known.text} ${t("Coach.Style.AlsoMore", data)}` };
        continue;
      }
      patterns.push({
        text: t("Coach.Style.MoreErrors", data),
        belongs: (move) => move.phase === phase,
        puzzles: { theme: phase, name: t(`Coach.Phase.${phase}`) },
      });
    }
  }
  if (afterOpening?.clear === "more") {
    strengths.push(t("Coach.Style.OpeningBetter", values(afterOpening)));
  }
  if (afterOpening?.clear === "less") {
    patterns.push({
      text: t("Coach.Style.OpeningWorse", values(afterOpening)),
      belongs: (move) => move.phase === "opening",
      puzzles: { theme: "opening", name: t("Coach.Phase.opening") },
    });
  }
  if (conversion?.clear === "more") {
    strengths.push(t("Coach.Style.ConvertsMore", values(conversion)));
  }
  if (conversion?.clear === "less") {
    patterns.push({
      text: t("Coach.Style.ConvertsLess", values(conversion)),
      belongs: () => false,
    });
  }
  const frequent = trends.themes.find(({ theme }) => theme !== "unclear");
  if (frequent && frequent.errors >= MIN_ERRORS) {
    patterns.push({
      text: t("Coach.Style.Frequent", {
        theme: t(`Coach.Trends.Theme.${frequent.theme}`),
        share: percent(frequent.share),
      }),
      belongs: (move) => move.error === frequent.theme,
    });
  }
  for (const { motif, errors, allowed } of trends.motifs) {
    const name = motif === "mate" ? t("Coach.Fact.forcedMate") : t(`Coach.Fact.${motif}`);
    patterns.push({
      text: t("Coach.Style.Motif", { name, count: errors, allowed, missed: errors - allowed }),
      belongs: (move) => move.motif === motif,
      puzzles: { theme: motif, name },
    });
  }

  const compared = style.errors.length === 3 && conversion && afterOpening;
  const pending = [
    ...(castling ? [] : [t("Coach.Style.Pending.Castling")]),
    ...(clock ? [] : [t("Coach.Style.Pending.Clock")]),
    ...(style.errors.some(({ phase }) => phase === "endgame")
      ? []
      : [t("Coach.Style.Pending.Endgame")]),
    ...(conversion ? [] : [t("Coach.Style.Pending.Conversion")]),
  ];

  return (
    <div className={classes.notes}>
      <h3>{t("Coach.Style.Title")}</h3>
      <NoteList title={t("Coach.Style.Habits")}>
        {habits.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </NoteList>
      <NoteList title={t("Coach.Style.Strengths")}>
        {strengths.length === 0 && (
          <li className={classes.note}>
            {compared ? t("Coach.Style.NoStrengths") : t("Coach.Style.NoStrengthsYet")}
          </li>
        )}
        {strengths.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </NoteList>
      <NoteList title={t("Coach.Style.Patterns")}>
        {patterns.length === 0 && <li className={classes.note}>{t("Coach.Trends.NoFindings")}</li>}
        {patterns.map((pattern) => (
          <li key={pattern.text}>
            {pattern.text}
            <PracticeButtons pattern={pattern} games={games} onPractise={onPractise} />
          </li>
        ))}
      </NoteList>
      {pending.length > 0 && (
        <p>
          {t("Coach.Style.Pending", {
            topics: new Intl.ListFormat(i18n.language).format(pending),
          })}
        </p>
      )}
      <p>{t("Coach.Style.About")}</p>
    </div>
  );
}

function NoteList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4>{title}</h4>
      <ul>{children}</ul>
    </div>
  );
}

function PracticeButtons({
  pattern: { belongs, puzzles },
  games,
  onPractise,
}: {
  pattern: Pattern;
  games: TrendGame[];
  onPractise?: (exercises: Exercise[]) => void;
}) {
  const { t } = useTranslation();
  const openPuzzles = useOpenPuzzles();
  const count = pickMistakes(games, belongs).length;

  const practise = async () => {
    try {
      const exercises = await loadExercises(pickMistakes(games, belongs));
      if (exercises.length > 0) onPractise?.(exercises);
    } catch (error) {
      notifications.show({
        color: "red",
        title: t("Coach.Games.ReviewsUnavailable"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  if (count === 0 && !puzzles) return null;
  return (
    <span className={classes.practice}>
      {count > 0 && (
        <Button
          size="xs"
          variant="light"
          disabled={!onPractise}
          title={onPractise ? undefined : t("Coach.Practice.NoEngine")}
          onClick={practise}
        >
          {t("Coach.Style.OwnMistakes", { count })}
        </Button>
      )}
      {puzzles && (
        <Button size="xs" variant="default" onClick={() => openPuzzles(puzzles.theme)}>
          {t("Coach.Style.Puzzles", { name: puzzles.name })}
        </Button>
      )}
    </span>
  );
}
