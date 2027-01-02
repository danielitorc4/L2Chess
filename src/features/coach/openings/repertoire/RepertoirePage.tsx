import { Alert, Button, Loader, SegmentedControl, Select } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Link } from "@tanstack/react-router";
import { useAtom, useAtomValue } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "../../coach.tokens.css";
import type { RepertoireMove, Side } from "../../contract";
import { coachLanguage, coachLevelAtom } from "../../explain";
import { useMoveText } from "../../MoveChip";
import { atomPerProfile, useProfileKey } from "../../profiles";
import { GapDetail } from "./GapDetail";
import { DEPTHS, type Gap, GOAL, MIN_REACH } from "./gaps";
import { formatLine, formatMove } from "./line";
import classes from "./RepertoirePage.module.css";
import { useSituation } from "./useSituation";
import { type Report, useChosenMoves, useGaps } from "./useRepertoire";

/** Nulo mientras no se elija: entonces depende del nivel. */
const depthAtom = atomPerProfile<number | null>(
  "coach-repertoire-depths",
  atomWithStorage<number | null>("coach-repertoire-depth", null),
);

const sideAtom = atomWithStorage<Side>("coach-repertoire-side", "white", undefined, {
  getOnInit: true,
});

/** Qué respuestas del rival no tiene preparadas el usuario, y qué jugar contra ellas. */
export function RepertoirePage() {
  return <ProfileRepertoire key={useProfileKey()} />;
}

function ProfileRepertoire() {
  const { t } = useTranslation();
  const [side, setSide] = useAtom(sideAtom);
  const level = useAtomValue(coachLevelAtom);
  const [chosenDepth, setDepth] = useAtom(depthAtom);
  const depth = chosenDepth ?? DEPTHS[level];
  const { chosen, error: chosenError, choose, remove } = useChosenMoves();
  const { played, missing, report, error } = useGaps(side, depth, chosen);
  const [selected, setSelected] = useState<string | null>(null);
  const gap = report?.gaps.find(({ position }) => position === selected) ?? report?.gaps[0];
  const failure = chosenError ?? error;

  const change = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (reason) {
      notifications.show({
        color: "red",
        title: t("Coach.Repertoire.SaveFailed"),
        message: reason instanceof Error ? reason.message : String(reason),
      });
    }
  };

  return (
    <div className={classes.page}>
      <header className={classes.header}>
        <h1>{t("SideBar.Repertoire")}</h1>
        <SegmentedControl
          size="xs"
          value={side}
          onChange={(value) => setSide(value as Side)}
          data={(["white", "black"] as const).map((value) => ({
            value,
            label: t(`Coach.Repertoire.Side.${value}`),
          }))}
        />
        <Select
          size="xs"
          aria-label={t("Coach.Repertoire.Depth")}
          allowDeselect={false}
          value={String(depth)}
          onChange={(value) => setDepth(Number(value))}
          data={Object.values(DEPTHS).map((value) => ({
            value: String(value),
            label: t("Coach.Repertoire.UpTo", { move: value }),
          }))}
        />
      </header>
      {failure ? (
        <Alert color="red" title={t("Coach.Repertoire.Failed")}>
          {failure.message}
        </Alert>
      ) : missing ? (
        <p>
          {t("Coach.Repertoire.Missing", { count: missing })}{" "}
          <Link to="/games">{t("Coach.Practice.GoToGames")}</Link>
        </p>
      ) : !report || !played ? (
        <p className={classes.loading}>
          <Loader size="sm" /> {t("Coach.Repertoire.Searching")}
        </p>
      ) : (
        <>
          <Summary report={report} side={side} depth={depth} />
          <div className={classes.columns}>
            <div className={classes.list}>
              {report.gaps.length > 0 && (
                <>
                  <h2>{t("Coach.Repertoire.Gaps", { count: report.gaps.length })}</h2>
                  <ul>
                    {report.gaps.map((item) => (
                      <li key={item.position}>
                        <GapRow
                          gap={item}
                          active={item === gap}
                          onSelect={() => setSelected(item.position)}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <ChosenMoves
                moves={(chosen ?? []).filter(
                  ({ line }) => (line.length % 2 === 0) === (side === "white"),
                )}
                onRemove={(position) => change(() => remove(position))}
              />
            </div>
            {gap && (
              <GapDetail
                key={gap.position}
                gap={gap}
                side={side}
                played={played}
                onChoose={(san) =>
                  change(() => choose({ position: gap.position, san, line: gap.line }))
                }
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Summary({ report, side, depth }: { report: Report; side: Side; depth: number }) {
  const { t } = useTranslation();
  // Hacia abajo: un 95 % redondeado parecería la meta cumplida.
  const covered = Math.floor(100 * report.covered);
  const goal = Math.round(100 * GOAL);
  return (
    <section className={classes.summary}>
      <h2>{t("Coach.Repertoire.Covered", { covered, move: depth })}</h2>
      <div
        className={classes.track}
        role="img"
        aria-label={t("Coach.Repertoire.Goal", { covered, goal })}
      >
        <span style={{ width: `${covered}%` }} />
        <i style={{ left: `${goal}%` }} />
      </div>
      <p>
        {covered >= goal
          ? t("Coach.Repertoire.GoalReached", { goal })
          : t("Coach.Repertoire.GoalPending", { goal })}{" "}
        {t("Coach.Repertoire.About", { rare: Math.round(1 / MIN_REACH) })}
      </p>
      <p>
        {t(`Coach.Repertoire.Source.${report.source}`, { side: t(`Coach.Repertoire.${side}`) })}{" "}
        {report.problem === "session" && (
          <>
            {t("Coach.Repertoire.Session")} <Link to="/accounts">{t("Coach.Opening.SignIn")}</Link>
          </>
        )}
        {report.problem === "connection" && t("Coach.Repertoire.Connection")}
      </p>
    </section>
  );
}

function GapRow({ gap, active, onSelect }: { gap: Gap; active: boolean; onSelect: () => void }) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const situation = useSituation();
  return (
    <button type="button" className={classes.row} aria-pressed={active} onClick={onSelect}>
      <b>{formatLine(gap.line, moveText) || t("Coach.Repertoire.Start")}</b>
      <span>{t("Coach.Repertoire.OneIn", { count: Math.round(1 / gap.reach) })}</span>
      <small>{situation(gap)}</small>
    </button>
  );
}

function ChosenMoves({
  moves,
  onRemove,
}: {
  moves: RepertoireMove[];
  onRemove: (position: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  if (moves.length === 0) return null;
  return (
    <>
      <h2>{t("Coach.Repertoire.Chosen")}</h2>
      <ul>
        {moves.toReversed().map(({ position, san, line }) => (
          <li key={position} className={classes.chosen}>
            <span>
              {formatLine(line, moveText)} <b>{formatMove(line.length, moveText(san))}</b>
            </span>
            <Button size="compact-xs" variant="default" onClick={() => onRemove(position)}>
              {t("Coach.Repertoire.Remove")}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}
