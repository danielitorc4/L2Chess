import { Button } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import type { NormalMove } from "chessops";
import { INITIAL_FEN } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";
import { useAtomValue } from "jotai";
import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { jumpToNextPuzzleAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import { positionFromFen } from "@/utils/chessops";
import type { OpeningExercise } from "../contract";
import { ExplainPanel } from "../ExplainPanel";
import { coachLanguage } from "../explain";
import { useMoveText } from "../MoveChip";
import { findIdea } from "../openings/ideas/catalog";
import { OpeningIdea } from "../openings/ideas/OpeningIdea";
import { fenAfter } from "../openings/repertoire/gaps";
import { formatLine, formatMove } from "../openings/repertoire/line";
import { PuzzleBoardArea } from "../PuzzleBoardArea";
import { AUTO_NEXT_DELAY, type Result, TAB } from "./ExerciseView";
import { MistakeBoard } from "./MistakeBoard";
import classes from "./MistakesPage.module.css";
import { formatDay } from "./schedule";

/** Recordar la respuesta elegida. Solo vale esa: se trata de fijar un repertorio. */
export function OpeningExerciseView({
  exercise: { line, san },
  progress,
  result,
  onResult,
  onPrevious,
  onNext,
  onExit,
}: {
  exercise: OpeningExercise;
  progress: { number: number; total: number };
  result: Result | undefined;
  onResult: (correct: boolean) => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onExit: () => void;
}) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const [fen] = useState(() => line.reduce((fen, move) => fenAfter(fen, move) ?? fen, INITIAL_FEN));
  const [store] = useState(() => {
    const tree = createTreeStore();
    tree.getState().setFen(fen);
    return tree;
  });
  const [wrong, setWrong] = useState<string | null>(null);
  const [solved, setSolved] = useState<"answered" | "revealed" | null>(null);
  const [position] = positionFromFen(fen);
  const side = line.length % 2 === 0 ? "white" : "black";
  const answer = formatMove(line.length, moveText(san));

  const finish = (how: "answered" | "revealed") => {
    if (!result) onResult(how === "answered");
    const move = position && parseSan(position, san);
    store.getState().goToStart();
    if (move) store.getState().makeMove({ payload: move });
    setWrong(null);
    setSolved(how);
  };
  const play = (move: NormalMove) => {
    if (!position) return;
    const played = makeSan(position, move);
    if (played === san) {
      finish("answered");
      return;
    }
    if (!result) onResult(false);
    setWrong(formatMove(line.length, moveText(played)));
  };

  const autoNext = useAtomValue(jumpToNextPuzzleAtom);
  const advance = useEffectEvent(() => onNext?.());
  useEffect(() => {
    if (solved !== "answered" || !autoNext) return;
    const timer = setTimeout(() => advance(), AUTO_NEXT_DELAY);
    return () => clearTimeout(timer);
  }, [solved, autoNext]);

  const after = solved && fenAfter(fen, san);
  const idea = after ? findIdea(after) : null;
  return (
    <TreeStateContext.Provider value={store}>
      <div className={classes.practice}>
        <PuzzleBoardArea onPrevious={onPrevious} onNext={onNext}>
          <MistakeBoard orientation={side} trying={null} onMove={solved ? null : play} />
        </PuzzleBoardArea>

        <ExplainPanel tab={TAB} unsolved={!solved} />

        <section className={classes.exercise} aria-label={t("Coach.Practice.Exercise")}>
          <header>
            <span>{t("Coach.Practice.Progress", progress)}</span>
            <Button size="xs" variant="default" onClick={onExit}>
              {onNext ? t("Coach.Practice.Exit") : t("Coach.Practice.Finish")}
            </Button>
          </header>
          <h2>{side === "white" ? t("Fen.WhiteToMove") : t("Fen.BlackToMove")}</h2>
          <p>{t("Coach.Practice.OpeningTask")}</p>
          {line.length > 0 && <p className={classes.origin}>{formatLine(line, moveText)}</p>}
          <div className={classes.feedback} role="status">
            {wrong && (
              <p className={classes.wrong}>
                <IconX size="1.25rem" aria-hidden />
                {t("Coach.Practice.OpeningWrong", { move: wrong })}
              </p>
            )}
            {solved && (
              <p className={classes.right}>
                <IconCheck size="1.25rem" aria-hidden />
                {t("Coach.Practice.OpeningRight", { move: answer })}
              </p>
            )}
            {solved && result?.due && (
              <p>{t("Coach.Practice.ComesBack", { day: formatDay(result.due, i18n.language) })}</p>
            )}
          </div>
          {idea && after && <OpeningIdea idea={idea} fen={after} />}
          {!solved && (
            <Button variant="default" onClick={() => finish("revealed")}>
              {t("Coach.Practice.Solution")}
            </Button>
          )}
        </section>
      </div>
    </TreeStateContext.Provider>
  );
}
