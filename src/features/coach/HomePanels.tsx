import { Alert, Button, Loader } from "@mantine/core";
import { IconTargetArrow, IconUserPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import "./coach.tokens.css";
import { GameRow } from "./GameRow";
import { useImportedGames } from "./games";
import classes from "./HomePanels.module.css";
import { formatDay } from "./mistakes/schedule";
import { useStudyQueue } from "./mistakes/useStudyQueue";
import { useOpenGame } from "./openGame";
import { useProfileKey } from "./profiles";
import { byTime, MIN_ERRORS, trends } from "./trends/trends";
import { useTrendGames } from "./trends/useTrendGames";

/** Las que caben sin desplazarse en una pantalla de 1080 píxeles de alto. */
const SHOWN_GAMES = 12;

/** Las últimas partidas importadas. Al pulsar una, se abre en el tablero. */
export function LatestGames() {
  const { t } = useTranslation();
  const { games, isLoading } = useImportedGames();
  const openGame = useOpenGame();

  if (games.length === 0) {
    if (isLoading) return <Loader size="sm" />;
    return (
      <div className={classes.note}>
        <strong>{t("Coach.Games.Empty.Title")}</strong>
        <p>{t("Coach.Games.Empty.Text")}</p>
        <Button
          component={Link}
          to="/accounts"
          size="xs"
          leftSection={<IconUserPlus size="1rem" />}
        >
          {t("Coach.Games.AddAccount")}
        </Button>
      </div>
    );
  }
  return (
    <ul className={classes.games}>
      {games.slice(0, SHOWN_GAMES).map((game) => (
        <li key={game.key}>
          <GameRow imported={game} onSelect={() => openGame(game, game.player ?? "white")} />
        </li>
      ))}
    </ul>
  );
}

/** Lo que toca repasar y el error que más se repite, con acceso a Errores. */
export function PracticeSummary() {
  const { t } = useTranslation();
  const profile = useProfileKey();
  return (
    <div className={classes.practice}>
      <Today key={`today ${profile}`} />
      <Pattern key={`pattern ${profile}`} />
      <Button
        component={Link}
        to="/mistakes"
        variant="default"
        leftSection={<IconTargetArrow size="1.125rem" />}
      >
        {t("Coach.Home.GoToMistakes")}
      </Button>
    </div>
  );
}

function Today() {
  const { t, i18n } = useTranslation();
  const { games, isLoading } = useImportedGames();
  const { data, error } = useStudyQueue(games, isLoading);

  if (error) {
    return (
      <Alert color="red" title={t("Coach.Games.ReviewsUnavailable")}>
        {error.message}
      </Alert>
    );
  }
  if (!data) return <Loader size="sm" />;
  const { nextDue, waiting } = data;
  const exercises = [...data.exercises, ...data.openings];
  const reviews = exercises.filter(({ card }) => card !== null).length;
  const started = exercises.length > 0 || nextDue !== null || waiting > 0;
  return (
    <div className={classes.note}>
      <strong>
        {exercises.length > 0
          ? t("Coach.Practice.Today", { count: exercises.length })
          : started
            ? t("Coach.Practice.Done")
            : t("Coach.Practice.Empty")}
      </strong>
      {exercises.length > 0 && (
        <p>{t("Coach.Practice.Mix", { reviews, fresh: exercises.length - reviews })}</p>
      )}
      {exercises.length === 0 && nextDue && (
        <p>{t("Coach.Practice.NextDue", { day: formatDay(nextDue, i18n.language) })}</p>
      )}
      {!started && <p>{t("Coach.Practice.Empty.Text")}</p>}
    </div>
  );
}

function Pattern() {
  const { t } = useTranslation();
  const { games } = useTrendGames();
  const frequent = useMemo(
    () => games && trends(games, byTime).themes.find(({ theme }) => theme !== "unclear"),
    [games],
  );
  // Si no se pueden leer los análisis, ya lo dice el aviso de arriba.
  if (!games) return null;
  return (
    <p>
      {frequent && frequent.errors >= MIN_ERRORS
        ? t("Coach.Style.Frequent", {
            theme: t(`Coach.Trends.Theme.${frequent.theme}`),
            share: Math.round(100 * frequent.share),
          })
        : t("Coach.Home.PatternPending")}
    </p>
  );
}
