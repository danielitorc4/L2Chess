import { Button, Loader } from "@mantine/core";
import { IconArrowRight, IconChessFilled } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import { commands } from "@/bindings";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { createTab } from "@/utils/tabs";
import { unwrap } from "@/utils/unwrap";
import type { GameReview, Mistake, Side } from "./contract";
import { coachLanguage } from "./explain";
import { formatClock } from "./format";
import { GradeMark } from "./GradeMark";
import classes from "./GamesPage.module.css";
import { cancelReview, gamePgn, type ImportedGame, requestReview, useGameNotes } from "./games";
import { coachModeAtom } from "./layout";
import { replayLine } from "./lines";
import { useMoveText } from "./MoveChip";
import { gradeOf, tabReviewsAtom } from "./review";

export function GameDetail({ imported }: { imported: ImportedGame }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const setTabs = useSetAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const setTabReviews = useSetAtom(tabReviewsAtom);
  const expert = useAtomValue(coachModeAtom) === "expert";
  const { game, key, player, review } = imported;
  const { data, error } = useSWR(
    review.type === "reviewed" ? ["coach-review", key, review.summary.reviewedAt] : null,
    async () => unwrap(await commands.getGameReview(key)),
  );
  const mistakes = data?.mistakes.filter((mistake) => expert || mistake.moment) ?? [];

  /** Abre la partida en el tablero, en la posición que deja la media jugada `ply`. */
  const openGame = async (ply?: number) => {
    const id = await createTab({
      tab: { name: `${game.white} - ${game.black}`, type: "analysis" },
      setTabs,
      setActiveTab,
      pgn: gamePgn(imported),
      headers: { ...game, orientation: data?.player ?? player ?? "white" },
      position: ply === undefined ? [] : Array(ply + 1).fill(0),
    });
    setTabReviews((current) => ({ ...current, [id]: key }));
    navigate({ to: "/" });
  };

  return (
    <section className={classes.detail}>
      <header>
        <div>
          <h2>
            {game.white} – {game.black}
          </h2>
          <p>{game.result.replace("1/2-1/2", "½–½")}</p>
        </div>
        <Button
          variant="default"
          leftSection={<IconChessFilled size="1.125rem" />}
          onClick={() => openGame()}
        >
          {t("Coach.Games.Open")}
        </Button>
      </header>

      {review.type === "reviewed" ? (
        <>
          {error && <p role="alert">{t("Coach.Games.ReviewFailed")}</p>}
          {!data && !error && <Loader size="sm" />}
          {data && (
            <>
              <Notes imported={imported} review={data} />
              <h3>{expert ? t("Coach.Games.Mistakes") : t("Coach.Games.MomentsTitle")}</h3>
              {mistakes.length === 0 && <p>{t("Coach.Games.NoMoments")}</p>}
              <ul className={classes.moments}>
                {mistakes.map((mistake) => (
                  <li key={mistake.ply}>
                    <MistakeRow
                      review={data}
                      mistake={mistake}
                      onOpen={() => openGame(mistake.ply)}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <ReviewRequest imported={imported} />
      )}
    </section>
  );
}

function Notes({ imported, review }: { imported: ImportedGame; review: GameReview }) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const { texts, explanation } = useGameNotes(imported, review, moveText);
  return (
    <div className={classes.notes}>
      <h3>{t("Coach.Notes.Title")}</h3>
      <ul>
        {texts.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      {explanation && <p>{explanation}</p>}
    </div>
  );
}

function ReviewRequest({ imported }: { imported: ImportedGame }) {
  const { t } = useTranslation();
  const { review, player, key, game } = imported;
  if (review.type === "reviewing") {
    return (
      <p className={classes.reviewing} role="status">
        <Loader size="1rem" /> {t("Coach.Games.Reviewing")}
      </p>
    );
  }
  if (review.type === "queued") {
    return (
      <div className={classes.request}>
        <p>{t("Coach.Games.Queued")}</p>
        <Button size="xs" variant="default" onClick={() => cancelReview(key)}>
          {t("Common.Cancel")}
        </Button>
      </div>
    );
  }
  const sides: Side[] = ["white", "black"];
  return (
    <div className={classes.request}>
      <p>
        {review.type === "failed" ? (
          <>
            {t("Coach.Games.ReviewFailed")} <small>{review.error}</small>
          </>
        ) : player ? (
          t("Coach.Games.Pending")
        ) : (
          t("Coach.Games.WhichSide")
        )}
      </p>
      {player ? (
        <Button onClick={() => requestReview(imported)}>{t("Coach.Games.Review")}</Button>
      ) : (
        sides.map((side) => (
          <Button key={side} variant="default" onClick={() => requestReview(imported, side)}>
            {t("Coach.Games.ReviewAs", { player: game[side] })}
          </Button>
        ))
      )}
    </div>
  );
}

function MistakeRow({
  review,
  mistake,
  onOpen,
}: {
  review: GameReview;
  mistake: Mistake;
  onOpen: () => void;
}) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const { verdict, fen, move, phase, clock, missedOpportunity } = mistake;
  const grade = gradeOf(review, mistake.ply);
  const [played] = replayLine(fen, {
    moves: [move],
    score: { type: "cp", value: 0 },
    depth: 0,
  });
  const details = [
    t(`Coach.Phase.${phase}`),
    `${Math.round(verdict.winChanceBest)} % → ${Math.round(verdict.winChancePlayed)} %`,
    clock !== null && t("Coach.Games.Clock", { time: formatClock(clock) }),
  ];
  return (
    <button type="button" className={classes.moment} onClick={onOpen}>
      <GradeMark grade={grade} size="28px" />
      <span className={classes.names}>
        <b>
          {played ? `${played.number}${moveText(played.san)}` : move}{" "}
          <span>{t(`Coach.Grade.${grade}`)}</span>
          {missedOpportunity && grade !== "miss" && <em>{t("Coach.Games.Missed")}</em>}
        </b>
        <small>{details.filter(Boolean).join(" · ")}</small>
      </span>
      <span className={classes.open}>
        {t("Coach.Games.SeeOnBoard")} <IconArrowRight size="1rem" aria-hidden />
      </span>
    </button>
  );
}
