import { ActionIcon, Alert, Button, Loader, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconChess,
  IconFileImport,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
  IconSettings,
  IconUserPlus,
} from "@tabler/icons-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { open } from "@tauri-apps/plugin-dialog";
import { readTextFile } from "@tauri-apps/plugin-fs";
import cx from "clsx";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  activeTabAtom,
  enginesAtom,
  gamePlayer1SettingsAtom,
  gamePlayer2SettingsAtom,
  sessionsAtom,
  tabsAtom,
} from "@/state/atoms";
import { createTab } from "@/utils/tabs";
import "./coach.tokens.css";
import { findStockfish } from "./explain";
import { formatTimeControl, outcomeFor } from "./format";
import { GameDetail } from "./GameDetail";
import classes from "./GamesPage.module.css";
import {
  type ImportedGame,
  importPgn,
  setReviewsPaused,
  syncGames,
  useImportedGames,
  useImportStatus,
} from "./games";
import { ReviewLimit } from "./ReviewLimit";

export function GamesPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { games, isLoading, reviewsError } = useImportedGames();
  const { importing, error, paused, engineMissing, waiting } = useImportStatus();
  const hasAccounts = useAtomValue(sessionsAtom).length > 0;
  const setTabs = useSetAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const engines = useAtomValue(enginesAtom);
  const player1 = useAtomValue(gamePlayer1SettingsAtom);
  const [player2, setPlayer2] = useAtom(gamePlayer2SettingsAtom);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = games.find((game) => game.key === selectedKey);

  const importFile = async () => {
    const path = await open({ filters: [{ name: "PGN", extensions: ["pgn"] }] });
    if (typeof path !== "string") return;
    try {
      const count = await importPgn(await readTextFile(path));
      notifications.show({ message: t("Coach.Games.Imported", { count }) });
    } catch {
      // `useImportStatus` ya trae el error y la página lo enseña.
    }
  };

  const play = async () => {
    // Ya configurada contra un motor, se respeta; si no, el rival es Stockfish.
    const engine = findStockfish(engines ?? []);
    if (engine && player1.type === "human" && player2.type === "human") {
      setPlayer2({ ...player2, type: "engine", engine, go: { t: "Depth", c: 24 } });
    }
    await createTab({ tab: { name: t("Home.NewGame"), type: "play" }, setTabs, setActiveTab });
    navigate({ to: "/" });
  };

  return (
    <div className={classes.page}>
      <header className={classes.header}>
        <h1>{t("SideBar.Games")}</h1>
        {waiting > 0 && (
          <span className={classes.progress} role="status">
            {!paused && !engineMissing && <Loader size="0.875rem" />}
            {t("Coach.Games.Waiting", { count: waiting })}
          </span>
        )}
        {(waiting > 0 || paused) && (
          <Button
            size="xs"
            variant="default"
            leftSection={paused ? <IconPlayerPlay size="1rem" /> : <IconPlayerPause size="1rem" />}
            onClick={() => setReviewsPaused(!paused)}
          >
            {paused ? t("Coach.Games.Resume") : t("Coach.Games.Pause")}
          </Button>
        )}
        {games.length > 0 && <ReviewLimit />}
        <span className={classes.spacer} />
        {hasAccounts && (
          <Button
            size="xs"
            variant="default"
            loading={importing}
            leftSection={<IconRefresh size="1rem" />}
            // El error de la descarga llega por `useImportStatus`.
            onClick={() => void syncGames().catch(() => {})}
          >
            {t("Coach.Games.Sync")}
          </Button>
        )}
        <Button
          size="xs"
          variant="default"
          leftSection={<IconFileImport size="1rem" />}
          onClick={importFile}
        >
          {t("Coach.Games.ImportPgn")}
        </Button>
        <Button size="xs" leftSection={<IconChess size="1rem" />} onClick={play}>
          {t("Coach.Games.Play")}
        </Button>
        <Tooltip label={t("Coach.Resources")}>
          <ActionIcon
            onClick={() => navigate({ to: "/settings", search: { tab: "resources" } })}
            size={30}
            variant="default"
            aria-label={t("Coach.Resources")}
          >
            <IconSettings size="1rem" />
          </ActionIcon>
        </Tooltip>
      </header>

      {engineMissing && (
        <Alert color="yellow">
          {t("Coach.Games.NoEngine")} <Link to="/engines">{t("Coach.NoEngine.Install")}</Link>
        </Alert>
      )}
      {reviewsError && (
        <Alert color="red" title={t("Coach.Games.ReviewsUnavailable")}>
          {t("Coach.Games.ReviewsUnavailable.Text")} <small>{reviewsError.message}</small>
        </Alert>
      )}
      {error && (
        <Alert color="red" title={t("Coach.Games.ImportFailed")}>
          {error}
        </Alert>
      )}

      {games.length === 0 ? (
        <div className={classes.empty}>
          {isLoading || importing ? (
            <>
              <Loader />
              {importing && <p role="status">{t("Coach.Games.Importing")}</p>}
            </>
          ) : (
            <>
              <h2>{t("Coach.Games.Empty.Title")}</h2>
              <p>{t("Coach.Games.Empty.Text")}</p>
              <Button
                component={Link}
                to="/accounts"
                leftSection={<IconUserPlus size="1.125rem" />}
              >
                {t("Coach.Games.AddAccount")}
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className={classes.columns}>
          <ul className={classes.list} aria-label={t("SideBar.Games")}>
            {games.map((game) => (
              <li key={game.key}>
                <GameRow
                  imported={game}
                  selected={game === selected}
                  onSelect={() => setSelectedKey(game.key)}
                />
              </li>
            ))}
          </ul>
          {selected ? (
            <GameDetail key={selected.key} imported={selected} />
          ) : (
            <div className={classes.empty}>
              <p>{t("Coach.Games.Choose")}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function GameRow({
  imported: { game, player, source, review },
  selected,
  onSelect,
}: {
  imported: ImportedGame;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const outcome = player && outcomeFor(game.result, player);
  const rival = player && (player === "white" ? game.black : game.white);
  const details = [
    game.date?.replaceAll(".", "-"),
    { lichess: "Lichess", chesscom: "Chess.com", pgn: "PGN" }[source],
    formatTimeControl(game.time_control),
    review.type === "reviewed" && review.summary.opening,
  ];
  return (
    <button
      type="button"
      className={cx(classes.row, selected && classes.selected)}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className={cx(classes.result, outcome && classes[outcome])}>
        {outcome ? t(`Coach.Outcome.${outcome}`) : game.result.replace("1/2-1/2", "½–½")}
      </span>
      <span className={classes.names}>
        <b>{rival ? t("Coach.Games.Against", { rival }) : `${game.white} – ${game.black}`}</b>
        <small>{details.filter(Boolean).join(" · ")}</small>
      </span>
      <ReviewLabel review={review} />
    </button>
  );
}

function ReviewLabel({ review }: { review: ImportedGame["review"] }) {
  const { t } = useTranslation();
  if (review.type === "reviewing")
    return <Loader size="1rem" aria-label={t("Coach.Review.reviewing")} />;
  if (review.type === "pending") return null;
  return (
    <span className={classes.state}>
      {review.type === "reviewed"
        ? t("Coach.Games.Moments", { count: review.summary.moments })
        : t(`Coach.Review.${review.type}`)}
    </span>
  );
}
