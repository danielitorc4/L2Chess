import { useTranslation } from "react-i18next";
import { formatTimeControl } from "./format";
import classes from "./GamesPage.module.css";
import type { ImportedGame } from "./games";
import { useOpeningName } from "./openings/names/names";

/** Rival, fecha, origen y ritmo de una partida, para las listas. */
export function GameNames({
  imported: { game, player, source, review },
}: {
  imported: ImportedGame;
}) {
  const { t } = useTranslation();
  const openingName = useOpeningName();
  const rival = player && (player === "white" ? game.black : game.white);
  const details = [
    game.date?.replaceAll(".", "-"),
    { lichess: "Lichess", chesscom: "Chess.com", pgn: "PGN" }[source],
    formatTimeControl(game.time_control, t),
    review.type === "reviewed" && openingName(review.summary.opening ?? ""),
  ];
  return (
    <span className={classes.names}>
      <b>{rival ? t("Coach.Games.Against", { rival }) : `${game.white} – ${game.black}`}</b>
      <small>{details.filter(Boolean).join(" · ")}</small>
    </span>
  );
}
