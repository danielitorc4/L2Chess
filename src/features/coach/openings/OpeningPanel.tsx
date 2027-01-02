import { Loader, SegmentedControl, Select } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Link } from "@tanstack/react-router";
import cx from "clsx";
import { useAtom, useAtomValue } from "jotai";
import { useContext, useMemo } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr/immutable";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { referenceDbAtom } from "@/state/atoms";
import { getOpening, getVariationLine } from "@/utils/chess";
import { getDatabases } from "@/utils/db";
import { formatScore } from "@/utils/score";
import { getNodeAtPath } from "@/utils/treeReducer";
import coach from "../coach.module.css";
import "../coach.tokens.css";
import type { OpeningMove } from "../contract";
import { coachLanguage } from "../explain";
import { useMoveText } from "../MoveChip";
import { OpeningCard } from "./ideas/OpeningCard";
import { useOpeningName } from "./names/names";
import classes from "./openings.module.css";
import { type ScoredMove, useMoveScores } from "./scores";
import {
  LEVELS,
  type OpeningSource,
  type OpeningStats,
  openingFiltersAtom,
  type RatingGroup,
  ratingRange,
  SPEEDS,
  type SpeedGroup,
  useOpeningStats,
  useRatings,
} from "./stats";

/** Las jugadas que se enseñan y se valoran: las demás casi no se juegan. */
const SHOWN = 8;
/** Al recorrer la partida deprisa no se consulta cada posición. */
const PAUSE_MS = 250;

/** Nombre de la apertura, qué se juega en la posición, con qué resultado y qué opina el motor. */
export function OpeningPanel() {
  const { t } = useTranslation();
  const store = useContext(TreeStateContext)!;
  const current = useStore(store, (s) => s.currentNode().fen);
  const root = useStore(store, (s) => s.root);
  const position = useStore(store, (s) => s.position);
  const fens = useMemo(
    () => position.map((_, i) => getNodeAtPath(root, position.slice(0, i + 1)).fen),
    [root, position],
  );
  const [fen] = useDebouncedValue(current, PAUSE_MS);
  const makeMove = useStore(store, (s) => s.makeMove);
  const { data: stats, isLoading, error } = useOpeningStats(fen);
  const shown = useMemo(() => stats?.moves.slice(0, SHOWN) ?? [], [stats]);
  // Sin estadísticas, el motor sigue teniendo algo que decir.
  const settled = stats !== undefined || error !== undefined;
  const evaluation = useMoveScores(fen, settled ? shown.map((move) => move.san) : null);

  return (
    <section className={coach.panel} aria-label={t("Coach.Opening")}>
      <div className={cx(coach.content, classes.content)}>
        <OpeningTitle />
        <Filters />
        {stats && <Notice stats={stats} />}
        {error && (
          <p className={coach.error} role="alert">
            {t("Coach.Opening.Failed")} <small>{error.message}</small>
          </p>
        )}
        {isLoading ? (
          <Loader size="sm" />
        ) : (
          <MoveTable
            moves={shown}
            total={(stats?.moves ?? []).reduce((sum, move) => sum + games(move), 0)}
            scores={evaluation.scores}
            evaluating={evaluation.isLoading}
            // Con la pausa, la tabla puede ser todavía la de la posición anterior.
            onPlay={fen === current ? (san) => makeMove({ payload: san }) : undefined}
          />
        )}
        {evaluation.error && (
          <p className={coach.error}>
            {t("Coach.Opening.EngineFailed")} <small>{evaluation.error.message}</small>
          </p>
        )}
        {!evaluation.hasEngine && (
          <p className={coach.hint}>
            {t("Coach.Opening.NoEngine")} <Link to="/engines">{t("Coach.NoEngine.Install")}</Link>
          </p>
        )}
        <OpeningCard fens={fens} />
      </div>
    </section>
  );
}

function OpeningTitle() {
  const { t } = useTranslation();
  const openingName = useOpeningName();
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const position = useStore(store, (s) => s.position);
  // La misma clave que `OpeningName`: se busca una vez para los dos.
  const { data: name } = useSWR(
    ["opening", root.fen, ...getVariationLine(root, position)],
    () => getOpening(root, position),
    { keepPreviousData: true },
  );
  return <h2 className={classes.title}>{openingName(name ?? "") || t("Coach.Opening.Unnamed")}</h2>;
}

function Filters() {
  const { t } = useTranslation();
  const [filters, setFilters] = useAtom(openingFiltersAtom);
  const own = ratingRange(useRatings("own"));
  const range = own.to === null ? `${own.from}+` : `${own.from}–${own.to + 1}`;
  return (
    <div className={classes.filters}>
      <SegmentedControl
        fullWidth
        size="xs"
        value={filters.source}
        onChange={(source) => setFilters({ ...filters, source: source as OpeningSource })}
        data={(["players", "masters", "local"] as const).map((value) => ({
          value,
          label: t(`Coach.Opening.Source.${value}`),
        }))}
      />
      {filters.source !== "masters" && (
        <div className={classes.selects}>
          <Select
            size="xs"
            aria-label={t("Coach.Opening.Level")}
            allowDeselect={false}
            value={filters.level}
            onChange={(level) => setFilters({ ...filters, level: level as RatingGroup })}
            data={LEVELS.map((value) => ({
              value,
              label: t(`Coach.Opening.Level.${value}`, { range }),
            }))}
          />
          {filters.source === "players" && (
            <Select
              size="xs"
              aria-label={t("Coach.Opening.Speed")}
              allowDeselect={false}
              value={filters.speed}
              onChange={(speed) => setFilters({ ...filters, speed: speed as SpeedGroup })}
              data={SPEEDS.map((value) => ({ value, label: t(`Coach.Opening.Speed.${value}`) }))}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** De dónde salen los datos cuando no son los pedidos. */
function Notice({ stats }: { stats: OpeningStats }) {
  const { t, i18n } = useTranslation();
  const { source } = useAtomValue(openingFiltersAtom);
  const database = useAtomValue(referenceDbAtom);
  const { data: databases } = useSWR("databases", () => getDatabases());
  const found = databases?.find((db) => db.file === database);
  const name = (found?.type === "success" && found.title) || t("Coach.Opening.Source.local");

  if (stats.problem === null) {
    if (source !== "local" || database) return null;
    return (
      <p className={coach.hint}>
        {t("Coach.Opening.NoDatabase")}{" "}
        <Link to="/databases">{t("Coach.Opening.ChooseDatabase")}</Link>
      </p>
    );
  }
  return (
    <p className={coach.hint}>
      {t(`Coach.Opening.Problem.${stats.problem}`)}{" "}
      {stats.fetchedAt
        ? t("Coach.Opening.Saved", {
            date: new Date(stats.fetchedAt).toLocaleDateString(i18n.language),
          })
        : database && t("Coach.Opening.FromDatabase", { name })}{" "}
      {stats.problem === "session" && <Link to="/accounts">{t("Coach.Opening.SignIn")}</Link>}
    </p>
  );
}

const games = ({ white, draws, black }: OpeningMove) => white + draws + black;

function MoveTable({
  moves,
  total,
  scores = [],
  evaluating,
  onPlay,
}: {
  moves: OpeningMove[];
  total: number;
  scores: ScoredMove[] | undefined;
  evaluating: boolean;
  onPlay: ((san: string) => void) | undefined;
}) {
  const { t, i18n } = useTranslation();
  const moveText = useMoveText(coachLanguage(i18n.language));
  const unplayed = scores.filter(({ san }) => moves.every((move) => move.san !== san));
  const rows = [...moves, ...unplayed.map(({ san }) => ({ san, white: 0, draws: 0, black: 0 }))];
  const count = (value: number) => Intl.NumberFormat(i18n.language).format(value);

  return (
    <>
      <p className={coach.hint}>
        {total > 0
          ? t("Coach.Opening.Games", { count: total, total: count(total) })
          : t("Coach.Opening.NoGames")}
      </p>
      {rows.length > 0 && (
        <table className={classes.table}>
          <thead>
            <tr>
              <th>{t("Coach.Opening.Move")}</th>
              <th>{t("Coach.Opening.Share")}</th>
              <th className={classes.results}>{t("Coach.Opening.Results")}</th>
              <th>{t("Coach.Opening.Engine")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((move) => {
              const scored = scores.find(({ san }) => san === move.san);
              const best = scored !== undefined && scored === scores[0];
              return (
                <tr key={move.san}>
                  <td>
                    <button
                      type="button"
                      className={coach.move}
                      disabled={!onPlay}
                      onClick={() => onPlay?.(move.san)}
                    >
                      {moveText(move.san)}
                    </button>
                  </td>
                  <td title={count(games(move))}>
                    {games(move) > 0 ? share(games(move) / total) : "–"}
                  </td>
                  <td>{games(move) > 0 && <Results move={move} />}</td>
                  <td>
                    {scored ? (
                      <span
                        className={cx(classes.score, best && classes.best)}
                        title={best ? t("Coach.Opening.Best") : undefined}
                      >
                        {formatScore(scored.score, 1)}
                      </span>
                    ) : (
                      evaluating && <Loader size="0.75rem" color="gray" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

const share = (part: number) => (part < 0.01 ? "< 1 %" : `${Math.round(part * 100)} %`);

/** Victorias blancas, tablas y victorias negras. */
function Results({ move }: { move: OpeningMove }) {
  const { t } = useTranslation();
  const parts = (["white", "draws", "black"] as const).map((side) => ({
    side,
    percent: Math.round((move[side] / games(move)) * 100),
  }));
  const [white, draws, black] = parts.map((part) => part.percent);
  const label = t("Coach.Opening.ResultsLabel", { white, draws, black });
  return (
    <span className={classes.bar} role="img" aria-label={label} title={label}>
      {parts.map(({ side, percent }) => (
        <i key={side} className={classes[side]} style={{ flexGrow: percent }}>
          {percent >= 15 && percent}
        </i>
      ))}
    </span>
  );
}
