import { Alert, Button, Loader } from "@mantine/core";
import { IconArrowRight, IconCheck, IconX } from "@tabler/icons-react";
import { makeUci, type NormalMove, parseUci } from "chessops";
import { makeFen } from "chessops/fen";
import { useAtomValue } from "jotai";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { commands } from "@/bindings";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { jumpToNextPuzzleAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import { positionFromFen } from "@/utils/chessops";
import type { Tab } from "@/utils/tabs";
import type { Attempt, EngineSettings, Exercise, Verdict } from "../contract";
import { ExplainPanel } from "../ExplainPanel";
import { coachLanguage } from "../explain";
import type { ImportedGame } from "../games";
import { GradeMark } from "../GradeMark";
import { replayLine } from "../lines";
import { useMoveText } from "../MoveChip";
import { useOpenGame } from "../openGame";
import { PuzzleBoardArea } from "../PuzzleBoardArea";
import { type MoveClass, verdictClass } from "../review";
import { MistakeBoard, type Trying } from "./MistakeBoard";
import classes from "./MistakesPage.module.css";
import { formatDay } from "./schedule";

/** No es una pestaña abierta: solo separa lo que se pide aquí de lo de las demás. */
export const TAB: Tab = {
  name: "",
  value: "coach-mistakes",
  type: "analysis",
  gameOrigin: { kind: "none" },
};

/** Para ver que era correcta antes de pasar a la siguiente. */
export const AUTO_NEXT_DELAY = 1000;

/** El primer resultado, que es el que cuenta, y el día en que vuelve, si vuelve. */
export type Result = { correct: boolean; due: string | null };

type Status =
  | { type: "waiting" }
  | { type: "checking"; move: string; trying: Trying }
  | { type: "rejected"; move: string; attempt: Attempt }
  | { type: "failed"; error: string }
  /** `move` es nulo si se ha pedido la solución. */
  | { type: "solved"; move: string | null; verdict?: Verdict };

export function ExerciseView({
  exercise,
  engine,
  game,
  progress,
  result,
  onResult,
  onPrevious,
  onNext,
  onExit,
}: {
  exercise: Exercise;
  /** Ruta del motor. */
  engine: EngineSettings;
  game: ImportedGame | undefined;
  progress: { number: number; total: number };
  result: Result | undefined;
  onResult: (correct: boolean) => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onExit: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { fen, move: mistake, lines, verdict, times } = exercise;
  const [position] = positionFromFen(fen);
  const side = position?.turn ?? "white";
  const best = lines[1].moves[0];

  const [store] = useState(() => {
    const tree = createTreeStore();
    tree.getState().setFen(fen);
    return tree;
  });
  const current = useStore(store, (s) => s.currentNode().move);
  const [status, setStatus] = useState<Status>({ type: "waiting" });
  const solved = status.type === "solved";

  const moveText = useMoveText(coachLanguage(i18n.language));
  const openGame = useOpenGame();
  const moveName = (uci: string) => {
    const [move] = replayLine(fen, { moves: [uci], score: { type: "cp", value: 0 }, depth: 0 });
    return move ? `${move.number}${moveText(move.san)}` : uci;
  };
  const percent = (chance: number) => Math.round(chance);

  // Al pasar a otro ejercicio, la respuesta que aún se comprobaba ya no cuenta.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const show = (uci: string) => {
    store.getState().goToStart();
    store.getState().makeMove({ payload: parseUci(uci)! });
  };

  const play = async (move: NormalMove) => {
    if (!position) return;
    const uci = makeUci(move);
    const after = position.clone();
    after.play(move);
    const trying = { fen: makeFen(after.toSetup()), move };
    setStatus({ type: "checking", move: uci, trying });
    const checked = await commands.checkExerciseMove(engine, fen, uci, lines);
    if (!mounted.current) return;
    if (checked.status === "error") {
      setStatus({ type: "failed", error: checked.error });
      return;
    }
    const attempt = checked.data;
    if (!result) onResult(attempt.accepted);
    if (attempt.accepted) {
      show(uci);
      setStatus({ type: "solved", move: uci, verdict: attempt.verdict });
    } else {
      setStatus({ type: "rejected", move: uci, attempt });
    }
  };

  const reveal = () => {
    if (!result) onResult(false);
    show(best);
    setStatus({ type: "solved", move: null });
  };

  const autoNext = useAtomValue(jumpToNextPuzzleAtom);
  const advance = useEffectEvent(() => onNext?.());
  const solvedByUser = status.type === "solved" && status.move !== null;
  useEffect(() => {
    if (!solvedByUser || !autoNext) return;
    const timer = setTimeout(() => advance(), AUTO_NEXT_DELAY);
    return () => clearTimeout(timer);
  }, [solvedByUser, autoNext]);

  const answer = status.type === "solved" ? status.move : null;
  const answered = status.type === "solved" ? status.verdict : undefined;
  const comparison: { label: string; move: string; moveClass: MoveClass }[] = [
    { label: t("Coach.Practice.InGame"), move: mistake, moveClass: verdictClass(verdict) },
    ...(answer && answered && answer !== best
      ? [
          {
            label: t("Coach.Practice.YourAnswer"),
            move: answer,
            moveClass: verdictClass(answered),
          },
        ]
      : []),
    { label: t("Coach.Line.Best"), move: best, moveClass: "best" },
  ];
  const shown = current ? makeUci(current) : null;
  const details = game && [
    t("Coach.Games.Against", { rival: side === "white" ? game.game.black : game.game.white }),
    game.game.date?.replaceAll(".", "-"),
  ];

  return (
    <TreeStateContext.Provider value={store}>
      <div className={classes.practice}>
        <PuzzleBoardArea onPrevious={onPrevious} onNext={onNext}>
          <MistakeBoard
            orientation={side}
            trying={status.type === "checking" ? status.trying : null}
            onMove={solved || status.type === "checking" ? null : play}
          />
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
          <p>
            {t("Coach.Practice.Task", {
              move: moveName(mistake),
              before: percent(verdict.winChanceBest),
              after: percent(verdict.winChancePlayed),
            })}
          </p>
          {times > 1 && <p>{t("Coach.Practice.Times", { count: times })}</p>}
          {details && <p className={classes.origin}>{details.filter(Boolean).join(" · ")}</p>}

          <div className={classes.feedback} role="status">
            {status.type === "checking" && (
              <p>
                <Loader size="1rem" />{" "}
                {t("Coach.Practice.Checking", { move: moveName(status.move) })}
              </p>
            )}
            {status.type === "rejected" && (
              <p className={classes.wrong}>
                <IconX size="1.25rem" aria-hidden />
                {t("Coach.Practice.Wrong", {
                  move: moveName(status.move),
                  best: percent(status.attempt.verdict.winChanceBest),
                  after: percent(status.attempt.verdict.winChancePlayed),
                })}
              </p>
            )}
            {answer && (
              <p className={classes.right}>
                <IconCheck size="1.25rem" aria-hidden />
                {answer === best
                  ? t("Coach.Practice.RightBest", { move: moveName(answer) })
                  : t("Coach.Practice.Right", { move: moveName(answer) })}
              </p>
            )}
            {solved && result?.due && (
              <p>{t("Coach.Practice.ComesBack", { day: formatDay(result.due, i18n.language) })}</p>
            )}
          </div>
          {status.type === "failed" && (
            <Alert color="red" title={t("Coach.Practice.CheckFailed")}>
              {status.error}
            </Alert>
          )}

          {solved ? (
            <>
              <h3>{t("Coach.Practice.Compare")}</h3>
              <ul className={classes.comparison}>
                {comparison.map(({ label, move, moveClass }) => (
                  <li key={label}>
                    <button type="button" aria-pressed={shown === move} onClick={() => show(move)}>
                      <GradeMark grade={moveClass} size="22px" />
                      <b>{moveName(move)}</b>
                      <span>{label}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {game && (
                <Button
                  variant="default"
                  rightSection={<IconArrowRight size="1rem" />}
                  onClick={() => openGame(game, side, exercise.ply)}
                >
                  {t("Coach.Practice.SeeGame")}
                </Button>
              )}
            </>
          ) : (
            <Button variant="default" disabled={status.type === "checking"} onClick={reveal}>
              {t("Coach.Practice.Solution")}
            </Button>
          )}
        </section>
      </div>
    </TreeStateContext.Provider>
  );
}
