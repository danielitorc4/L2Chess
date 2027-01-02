import { ActionIcon, Button, Loader, Menu, SegmentedControl, Tooltip } from "@mantine/core";
import { useSessionStorage } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
  IconAdjustmentsHorizontal,
  IconArrowBackUp,
  IconChevronLeft,
  IconChevronRight,
  IconMessageQuestion,
} from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { makeUci } from "chessops";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useContext, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { currentGameStateAtom, currentPlayersAtom, currentPuzzleAtom } from "@/state/atoms";
import type { Puzzle } from "@/utils/puzzles";
import { positionFromFen } from "@/utils/chessops";
import type { Tab } from "@/utils/tabs";
import { getNodeAtPath, type TreeNode } from "@/utils/treeReducer";
import classes from "./coach.module.css";
import "./coach.tokens.css";
import type { Explanation, Level } from "./contract";
import { ExplanationView } from "./ExplanationView";
import { coachLanguage, coachLevelAtom, isAssisted, markAssisted, useExplain } from "./explain";
import { type CoachMode, coachModeAtom } from "./layout";
import { factShapes, type LineMove, type LineRef, replayLine } from "./lines";
import { useMoveText } from "./MoveChip";
import { type BoardPreview, boardPreviewAtom } from "./preview";
import { attackArrow, type Idea } from "./openings/ideas/card";
import { findIdea } from "./openings/ideas/catalog";
import { OpeningIdea } from "./openings/ideas/OpeningIdea";
import { useReviewedPosition, verdictClass } from "./review";
import { GradeMark } from "./GradeMark";

const LEVELS: Level[] = ["beginner", "intermediate", "advanced"];

/** Sobre la posición de la partida: en rojo, la respuesta que castiga el fallo; en verde, lo mejor. */
function restingShapes({ verdict }: Explanation, lines: LineMove[][]): BoardPreview["shapes"] {
  if (verdict.grade === "best" || verdict.grade === "good") return [];
  return [
    { move: lines[0]?.[1], brush: "red" },
    { move: lines[1]?.[0], brush: "green" },
  ].flatMap(({ move, brush }) =>
    move ? [{ orig: move.squares[0], dest: move.squares[1], brush }] : [],
  );
}

/** Idea de la última jugada, si es de una apertura con ficha. */
function openingIdea(root: TreeNode, position: number[]): Idea | null {
  return findIdea(position.map((_, i) => getNodeAtPath(root, position.slice(0, i + 1)).fen));
}

/** Los ataques que nombra la idea de la apertura. */
function ideaShapes(idea: Idea | null, fen: string): BoardPreview["shapes"] {
  const [board] = positionFromFen(fen);
  return (idea?.see ?? []).flatMap((attack) => {
    const arrow = board && attackArrow(board, attack);
    return arrow ? [{ orig: arrow[0], dest: arrow[1], brush: "green" }] : [];
  });
}

/** Mientras el ejercicio está sin resolver, explicar una jugada daría la solución. */
function useUnsolvedPuzzle(tab: Tab): boolean {
  const [puzzles] = useSessionStorage<Puzzle[]>({
    key: `${tab.value}-puzzles`,
    defaultValue: [],
  });
  const current = useAtomValue(currentPuzzleAtom);
  return tab.type === "puzzles" && puzzles[current]?.completion === "incomplete";
}

export function ExplainPanel({
  tab,
  unsolved: locked = false,
}: {
  tab: Tab;
  /** Hay un ejercicio sin resolver fuera de la pestaña de Ejercicios. */
  unsolved?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const position = useStore(store, (s) => s.position);
  const assisted = useStore(store, (s) => isAssisted(s.headers));
  const node = getNodeAtPath(root, position);
  const parent = position.length > 0 ? getNodeAtPath(root, position.slice(0, -1)) : null;
  const move = parent && node.move ? makeUci(node.move) : null;

  const [mode, setMode] = useAtom(coachModeAtom);
  const [level, setLevel] = useAtom(coachLevelAtom);
  const gameState = useAtomValue(currentGameStateAtom);
  const players = useAtomValue(currentPlayersAtom);
  const againstBot =
    tab.type === "play" && gameState === "playing" && players.white.type !== players.black.type;
  const unsolved = useUnsolvedPuzzle(tab) || locked;
  const moveClass = useReviewedPosition(tab.value)?.moveClass;
  // Contra el bot y en un ejercicio sin resolver sería una pista.
  const idea = useMemo(
    () => (move && !againstBot && !unsolved ? openingIdea(root, position) : null),
    [move, againstBot, unsolved, root, position],
  );
  const moveText = useMoveText(coachLanguage(i18n.language));

  const { explain, result, setDoubtful, error, isLoading, hasEngine } = useExplain(
    tab.value,
    parent?.fen ?? node.fen,
    move,
  );
  const lines = useMemo(
    () =>
      result?.explanation.lines.map((line) => replayLine(result.explanation.request.fen, line)) ??
      [],
    [result],
  );

  const [preview, setPreview] = useAtom(boardPreviewAtom);
  const clearPreview = useSetAtom(boardPreviewAtom);
  // Al cambiar el nivel, la explicación desaparece un render antes que su vista previa.
  const shown =
    preview?.nodeFen === node.fen && preview.position && lines[preview.position.ref.line]
      ? preview.position
      : null;

  const rest = useCallback(() => {
    const shapes = result ? restingShapes(result.explanation, lines) : ideaShapes(idea, node.fen);
    setPreview(result || shapes.length > 0 ? { nodeFen: node.fen, position: null, shapes } : null);
  }, [result, lines, idea, node.fen, setPreview]);

  useEffect(() => rest(), [rest]);
  useEffect(() => () => clearPreview(null), [clearPreview]);

  const show = (ref: LineRef, factId?: string) => {
    if (!result) return;
    const { explanation } = result;
    const shownMove = lines[ref.line]?.[ref.ply - 1];
    if (ref.ply > 0 && !shownMove) return;
    const facts = explanation.facts.filter((fact) =>
      factId
        ? fact.id === factId
        : fact.evidence.line === ref.line &&
          fact.evidence.ply === ref.ply &&
          explanation.sentences.some((sentence) => sentence.factIds.includes(fact.id)),
    );
    setPreview({
      nodeFen: node.fen,
      position: {
        ref,
        fen: shownMove?.fenAfter ?? explanation.request.fen,
        lastMove: shownMove?.squares,
      },
      shapes: facts.flatMap((fact) => factShapes(fact, explanation)),
    });
  };

  const ask = () => {
    if (againstBot) markAssisted(store.getState());
    explain();
  };

  const name = parent && node.san ? `${moveNumber(parent.fen)}${moveText(node.san)}` : null;

  return (
    <section className={classes.panel} aria-label={t("Coach.Explain")}>
      <div className={classes.toolbar}>
        <SegmentedControl
          size="xs"
          value={mode}
          onChange={(value) => setMode(value as CoachMode)}
          data={[
            { value: "simple", label: t("Coach.Mode.Simple") },
            { value: "expert", label: t("Coach.Mode.Expert") },
          ]}
        />
        {assisted && <span className={classes.chip}>{t("Coach.Assisted")}</span>}
        <Menu position="bottom-end">
          <Menu.Target>
            <Tooltip label={t("Coach.Level")}>
              <ActionIcon ml="auto" aria-label={t("Coach.Level")}>
                <IconAdjustmentsHorizontal size="1.125rem" />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>{t("Coach.Level")}</Menu.Label>
            <Menu.RadioGroup value={level} onChange={(value) => setLevel(value as Level)}>
              {LEVELS.map((value) => (
                <Menu.RadioItem key={value} value={value}>
                  {t(`Coach.Level.${value}`)}
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Dropdown>
        </Menu>
      </div>

      <div className={classes.content} aria-live="polite">
        {result ? (
          <ExplanationView
            result={result}
            moveClass={moveClass ?? verdictClass(result.explanation.verdict)}
            lines={lines}
            mode={mode}
            idea={idea && <OpeningIdea idea={idea} />}
            active={shown?.ref ?? null}
            onShow={show}
            onDoubtful={(doubtful) =>
              setDoubtful(doubtful).catch((cause: unknown) =>
                notifications.show({
                  color: "red",
                  title: t("Common.Error"),
                  message: String(cause),
                }),
              )
            }
          />
        ) : (
          <>
            <header className={classes.verdict}>
              {name && moveClass && <GradeMark grade={moveClass} size="34px" />}
              <div>
                <h2>
                  {name ?? t("Coach.Start.Title")}
                  {name && moveClass && <> · {t(`Coach.Grade.${moveClass}`)}</>}
                </h2>
                <p>
                  {name
                    ? t("Coach.Ask.Text")
                    : unsolved
                      ? t("Coach.Unsolved")
                      : t("Coach.Start.Text")}
                </p>
              </div>
            </header>
            {idea && <OpeningIdea idea={idea} />}
            {name && (
              <Button
                size="md"
                leftSection={
                  isLoading ? (
                    <Loader size="1rem" color="gray" />
                  ) : (
                    <IconMessageQuestion size="1.125rem" />
                  )
                }
                disabled={isLoading || unsolved || !hasEngine}
                onClick={ask}
              >
                {isLoading ? t("Coach.Loading") : t("Coach.ExplainMove", { move: name })}
              </Button>
            )}
            {name && unsolved && <p className={classes.hint}>{t("Coach.Unsolved")}</p>}
            {name && againstBot && !assisted && (
              <p className={classes.hint}>{t("Coach.AssistedHint")}</p>
            )}
            {!hasEngine && (
              <p className={classes.hint}>
                {t("Coach.NoEngine")} <Link to="/engines">{t("Coach.NoEngine.Install")}</Link>
              </p>
            )}
            {error && !isLoading && (
              <p className={classes.error} role="alert">
                {t("Coach.Failed")} <small>{error.message}</small>
              </p>
            )}
          </>
        )}
      </div>

      {shown && (
        <div className={classes.previewBar}>
          <ActionIcon
            aria-label={t("Coach.Preview.Previous")}
            disabled={shown.ref.ply <= 1}
            onClick={() => show({ line: shown.ref.line, ply: shown.ref.ply - 1 })}
          >
            <IconChevronLeft size="1.25rem" />
          </ActionIcon>
          <ActionIcon
            aria-label={t("Coach.Preview.Next")}
            disabled={shown.ref.ply >= lines[shown.ref.line].length}
            onClick={() => show({ line: shown.ref.line, ply: shown.ref.ply + 1 })}
          >
            <IconChevronRight size="1.25rem" />
          </ActionIcon>
          <span>{t("Coach.Preview")}</span>
          <Button
            ml="auto"
            size="xs"
            variant="default"
            leftSection={<IconArrowBackUp size="1rem" />}
            onClick={rest}
          >
            {t("Coach.Preview.Back")}
          </Button>
        </div>
      )}
    </section>
  );
}

/** `9.` o `9...`, según a quién le toca en `fen`. */
function moveNumber(fen: string): string {
  const [, turn, , , , fullmoves] = fen.split(" ");
  return `${fullmoves ?? 1}${turn === "b" ? "..." : "."}`;
}
