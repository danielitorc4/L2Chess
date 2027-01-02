import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import type { EngineSettings, Exercise, OpeningExercise } from "../contract";
import type { ImportedGame } from "../games";
import { ExerciseView, type Result } from "./ExerciseView";
import { OpeningExerciseView } from "./OpeningExerciseView";
import { localDay, nextReview } from "./schedule";

/** Un fallo de sus partidas o una respuesta de su repertorio. */
export type PracticeItem = Exercise | OpeningExercise;

/**
 * Una tanda de ejercicios. Los que se saltan siguen pendientes para hoy. Con
 * `scheduled` a falso es práctica libre: no se apunta ni mueve los repasos.
 */
export function Practice({
  exercises,
  engine,
  games,
  scheduled = true,
  onExit,
}: {
  exercises: PracticeItem[];
  engine: EngineSettings;
  games: ImportedGame[];
  scheduled?: boolean;
  onExit: () => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Record<string, Result>>({});
  const exercise = exercises[index];
  const { key } = exercise;

  const save = async (correct: boolean) => {
    if (!scheduled) {
      setResults((current) => ({ ...current, [key]: { correct, due: null } }));
      return;
    }
    const today = localDay(new Date());
    const { card, due } = nextReview(exercise.card, correct, today);
    setResults((current) => ({ ...current, [key]: { correct, due } }));
    const saved = await commands.answerExercise({
      kind: "san" in exercise ? "opening" : "mistake",
      key,
      today,
      correct,
      card,
      due,
    });
    if (saved.status === "ok") return;
    notifications.show({
      color: "red",
      title: t("Coach.Practice.SaveFailed"),
      message: saved.error,
    });
  };

  const shared = {
    progress: { number: index + 1, total: exercises.length },
    result: results[key],
    onResult: save,
    onPrevious: index > 0 ? () => setIndex(index - 1) : undefined,
    onNext: index + 1 < exercises.length ? () => setIndex(index + 1) : undefined,
    onExit,
  };
  if ("san" in exercise) return <OpeningExerciseView key={key} exercise={exercise} {...shared} />;
  return (
    <ExerciseView
      key={key}
      exercise={exercise}
      engine={engine}
      game={games.find((game) => game.key === exercise.gameKey)}
      {...shared}
    />
  );
}
