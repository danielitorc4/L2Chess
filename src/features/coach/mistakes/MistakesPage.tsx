import { Alert, Button, Loader } from "@mantine/core";
import { IconTargetArrow } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "../coach.tokens.css";
import type { StudyQueue } from "../contract";
import { engineAtom } from "../explain";
import { useImportedGames } from "../games";
import { useProfileKey } from "../profiles";
import { TrendsPanel } from "../trends/TrendsPanel";
import classes from "./MistakesPage.module.css";
import { Practice, type PracticeItem } from "./Practice";
import { formatDay } from "./schedule";
import { useStudyQueue } from "./useStudyQueue";

export function MistakesPage() {
  return <ProfileMistakes key={useProfileKey()} />;
}

function ProfileMistakes() {
  const { t } = useTranslation();
  const { games, isLoading } = useImportedGames();
  const { data, error, mutate } = useStudyQueue(games, isLoading);
  const engine = useAtomValue(engineAtom);
  // Copia de la cola al empezar: no cambia a mitad de la práctica.
  const [practising, setPractising] = useState<{
    exercises: PracticeItem[];
    scheduled: boolean;
  } | null>(null);

  if (practising && engine) {
    return (
      <Practice
        {...practising}
        engine={engine}
        games={games}
        onExit={() => {
          setPractising(null);
          void mutate();
        }}
      />
    );
  }

  return (
    <div className={classes.page}>
      <h1>{t("SideBar.Mistakes")}</h1>
      <section className={classes.today}>
        {error ? (
          <Alert color="red" title={t("Coach.Games.ReviewsUnavailable")}>
            {t("Coach.Games.ReviewsUnavailable.Text")} <small>{error.message}</small>
          </Alert>
        ) : data ? (
          <Today
            queue={data}
            hasEngine={engine !== undefined}
            onStart={() =>
              setPractising({
                exercises: [...data.exercises, ...data.openings],
                scheduled: true,
              })
            }
          />
        ) : (
          <Loader size="sm" />
        )}
      </section>
      <TrendsPanel
        onPractise={
          engine ? (exercises) => setPractising({ exercises, scheduled: false }) : undefined
        }
      />
    </div>
  );
}

function Today({
  queue: { exercises: mistakes, openings, waiting, nextDue },
  hasEngine,
  onStart,
}: {
  queue: StudyQueue;
  hasEngine: boolean;
  onStart: () => void;
}) {
  const { t, i18n } = useTranslation();
  const exercises = [...mistakes, ...openings];
  const reviews = exercises.filter((exercise) => exercise.card !== null).length;

  if (exercises.length === 0 && waiting === 0 && !nextDue) {
    return (
      <>
        <h2>{t("Coach.Practice.Empty")}</h2>
        <p>{t("Coach.Practice.Empty.Text")}</p>
        <Link to="/games">{t("Coach.Practice.GoToGames")}</Link>
      </>
    );
  }
  return (
    <>
      <h2>
        {exercises.length > 0
          ? t("Coach.Practice.Today", { count: exercises.length })
          : t("Coach.Practice.Done")}
      </h2>
      {exercises.length > 0 && (
        <>
          <p>{t("Coach.Practice.Mix", { reviews, fresh: exercises.length - reviews })}</p>
          <p>{t("Coach.Practice.About")}</p>
          <Button
            size="md"
            leftSection={<IconTargetArrow size="1.25rem" />}
            disabled={!hasEngine}
            onClick={onStart}
          >
            {t("Coach.Practice.Start")}
          </Button>
          {!hasEngine && (
            <p>
              {t("Coach.Practice.NoEngine")}{" "}
              <Link to="/engines">{t("Coach.NoEngine.Install")}</Link>
            </p>
          )}
        </>
      )}
      {exercises.length === 0 && nextDue && (
        <p>{t("Coach.Practice.NextDue", { day: formatDay(nextDue, i18n.language) })}</p>
      )}
      {waiting > 0 && <p>{t("Coach.Practice.Waiting", { count: waiting })}</p>}
    </>
  );
}
