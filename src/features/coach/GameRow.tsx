import { Loader } from "@mantine/core";
import cx from "clsx";
import { useTranslation } from "react-i18next";
import "./coach.tokens.css";
import { outcomeFor } from "./format";
import { GameNames } from "./GameNames";
import classes from "./GamesPage.module.css";
import type { ImportedGame } from "./games";

export function GameRow({
  imported,
  selected,
  onSelect,
}: {
  imported: ImportedGame;
  /** Falta si pulsarla no la elige, sino que la abre. */
  selected?: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const { game, player, review } = imported;
  const outcome = player && outcomeFor(game.result, player);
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
      <GameNames imported={imported} />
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
