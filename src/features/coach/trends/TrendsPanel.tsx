import { Alert, Loader } from "@mantine/core";
import type { TFunction } from "i18next";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "../coach.tokens.css";
import type { Exercise } from "../contract";
import { gameWeight, type Pace } from "../games/pace";
import { useOpeningName } from "../openings/names/names";
import { type Pattern, StyleNotes } from "./StyleNotes";
import {
  averageWeight,
  type Belongs,
  byTime,
  type ClockLeft,
  equally,
  equivalentGames,
  type Group,
  MIN_GAMES,
  type OpeningKey,
  paces as groupByPace,
  shortShare,
  type TrendGame,
  type Trends,
  trends as findTrends,
} from "./trends";
import classes from "./TrendsPanel.module.css";
import { useTrendGames } from "./useTrendGames";

/** Cómo juega el usuario y en qué falla más, con las partidas ya analizadas. */
export function TrendsPanel({ onPractise }: { onPractise?: (exercises: Exercise[]) => void }) {
  const { t } = useTranslation();
  const { games, error } = useTrendGames();
  return (
    <section className={classes.panel}>
      <h2>{t("Coach.Trends.Title")}</h2>
      {error ? (
        <Alert color="red" title={t("Coach.Games.ReviewsUnavailable")}>
          {error.message}
        </Alert>
      ) : !games ? (
        <Loader size="sm" />
      ) : games.length < MIN_GAMES ? (
        <p>
          {t("Coach.Trends.Empty", { count: MIN_GAMES - games.length, min: MIN_GAMES })}{" "}
          {t("Coach.Trends.Empty.Hint")}
        </p>
      ) : (
        <TrendsView games={games} onPractise={onPractise} />
      )}
    </section>
  );
}

function TrendsView({
  games,
  onPractise,
}: {
  games: TrendGame[];
  onPractise?: (exercises: Exercise[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const paces = useMemo(() => groupByPace(games), [games]);
  const [scope, setScope] = useState<Pace | "all">("all");
  const weigh = scope === "all" ? byTime : equally;
  const scoped = useMemo(
    () => (scope === "all" ? games : games.filter(({ pace }) => pace === scope)),
    [games, scope],
  );
  const shown = useMemo(() => findTrends(scoped, weigh), [scoped, weigh]);

  const number = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const weight = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const weightOf = (control: string) => weight.format(gameWeight(control));
  const paceName = (pace: Pace) => t(`Coach.Trends.Pace.${pace}`);
  const translate = useOpeningName();
  const openingName = ({ name, side }: OpeningKey) =>
    t(`Coach.Trends.With.${side}`, { name: translate(name) });
  // La misma escala en todas las barras, para poder compararlas.
  const max = Math.max(
    ...[...paces, ...shown.phases, ...shown.clocks, ...shown.openings].map(({ rate }) => rate ?? 0),
  );
  const row = (group: Group<unknown>, label: string) => (
    <RateRow
      group={group}
      label={label}
      max={max}
      format={number.format}
      weighted={scope === "all"}
    />
  );
  // Cada barra roja tiene aquí su frase: el color no es lo único que lo dice.
  const finding = (
    { rate, worseThan }: Group<unknown>,
    where: string,
    belongs: Belongs,
    puzzles?: string,
  ): Pattern[] =>
    rate === null || worseThan === null
      ? []
      : [
          {
            text: t("Coach.Trends.Finding", {
              where,
              rate: number.format(rate),
              rest: number.format(worseThan),
            }),
            belongs,
            puzzles: puzzles === undefined ? undefined : { theme: puzzles, name: where },
          },
        ];
  const findings = [
    ...shown.phases.flatMap((group) =>
      finding(
        group,
        t(`Coach.Phase.${group.key}`),
        (move) => move.phase === group.key,
        // Las fases se llaman igual en los temas de Lichess.
        group.key,
      ),
    ),
    ...shown.clocks.flatMap((group) =>
      finding(group, clockName(group.key, t), (move) => move.clock === group.key),
    ),
    ...shown.openings.flatMap((group) =>
      finding(
        group,
        openingName(group.key),
        (_, game) => game.opening === group.key.name && game.side === group.key.side,
      ),
    ),
  ];

  return (
    <>
      <p>{t("Coach.Trends.Text", { count: games.length })}</p>

      <fieldset className={classes.group}>
        <legend>{t("Coach.Trends.Pace")}</legend>
        <label className={classes.choice}>
          <input
            type="radio"
            name="coach-trends-pace"
            checked={scope === "all"}
            onChange={() => setScope("all")}
          />
          <span>{t("Coach.Trends.Pace.all")}</span>
        </label>
        {paces.map((pace) => (
          <label className={classes.choice} key={pace.key}>
            <input
              type="radio"
              name="coach-trends-pace"
              checked={scope === pace.key}
              onChange={() => setScope(pace.key)}
            />
            <RateRow
              group={pace}
              label={paceName(pace.key)}
              weight={weight.format(averageWeight(games.filter((game) => game.pace === pace.key)))}
              max={max}
              format={number.format}
            />
          </label>
        ))}
      </fieldset>

      {scope === "all" && (
        <>
          <p>
            {t("Coach.Trends.Weights", {
              one: weightOf("60"),
              three: weightOf("180"),
              five: weightOf("300"),
              days: weightOf("1/172800"),
            })}
          </p>
          <p className={classes.warning}>
            {t("Coach.Trends.Equivalent", {
              min: MIN_GAMES,
              count: equivalentGames(games.map(byTime)),
            })}{" "}
            {shown.missing === 0 && shortShare(games) > 0.5 && t("Coach.Trends.MostlyShort")}
          </p>
        </>
      )}

      {shown.missing > 0 ? (
        <p>
          {scope === "all"
            ? t("Coach.Trends.NotEnoughWeighted", { count: shown.missing })
            : t("Coach.Trends.Missing", { count: shown.missing })}
        </p>
      ) : (
        <>
          <StyleNotes
            games={scoped}
            weigh={weigh}
            trends={shown}
            findings={findings}
            onPractise={onPractise}
          />
          <div className={classes.groups}>
            <Section title={t("Coach.Trends.Phase")}>
              {shown.phases.map((phase) => (
                <li key={phase.key}>{row(phase, t(`Coach.Phase.${phase.key}`))}</li>
              ))}
            </Section>
            <Themes themes={shown.themes} />
            <Section title={t("Coach.Trends.Clock")}>
              {shown.clocks.length === 0 && <li>{t("Coach.Trends.NoClock")}</li>}
              {shown.clocks.map((clock) => (
                <li key={clock.key}>{row(clock, clockName(clock.key, t))}</li>
              ))}
            </Section>
            <Section title={t("Coach.Trends.Opening")}>
              {shown.openings.map((opening) => (
                <li key={`${opening.key.side}|${opening.key.name}`}>
                  {row(opening, openingName(opening.key))}
                </li>
              ))}
              {shown.otherOpenings > 0 && (
                <li className={classes.note}>
                  {scope === "all"
                    ? t("Coach.Trends.OtherOpeningsWeighted", {
                        count: shown.otherOpenings,
                        min: MIN_GAMES,
                      })
                    : t("Coach.Trends.OtherOpenings", {
                        count: shown.otherOpenings,
                        min: MIN_GAMES,
                      })}
                </li>
              )}
            </Section>
          </div>
        </>
      )}
    </>
  );
}

const clockName = (clock: ClockLeft, t: TFunction) => t(`Coach.Trends.Clock.${clock}`);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={classes.group}>
      <h3>{title}</h3>
      <ul>{children}</ul>
    </div>
  );
}

function RateRow({
  group: { games, moves, errors, missing, rate, worseThan },
  label,
  weight,
  weighted = false,
  max,
  format,
}: {
  group: Group<unknown>;
  label: string;
  /** Lo que cuenta de media cada partida, si hay que decirlo. */
  weight?: string;
  /** Las partidas que faltan son de las de 10 minutos. */
  weighted?: boolean;
  max: number;
  format: (value: number) => string;
}) {
  const { t } = useTranslation();
  return (
    <span
      className={classes.row}
      title={`${t("Coach.Trends.Errors", { count: errors })} · ${t("Coach.Trends.Moves", { count: moves })}`}
    >
      <span>
        {label}
        {weight !== undefined && <small> · {t("Coach.Trends.Weight", { weight })}</small>}
      </span>
      <small>
        {missing > 0
          ? weighted
            ? t("Coach.Trends.MissingWeighted", { count: missing })
            : t("Coach.Trends.Missing", { count: missing })
          : t("Coach.Trends.Games", { count: games })}
      </small>
      <b>{rate === null ? "–" : format(rate)}</b>
      <Bar share={rate === null || max === 0 ? 0 : rate / max} strong={worseThan !== null} />
    </span>
  );
}

function Themes({ themes }: { themes: Trends["themes"] }) {
  const { t } = useTranslation();
  return (
    <Section title={t("Coach.Trends.Theme")}>
      {themes.length === 0 && <li>{t("Coach.Notes.NoErrors")}</li>}
      {themes.map(({ theme, errors, share }) => (
        <li key={theme}>
          <span className={classes.row}>
            <span>{t(`Coach.Trends.Theme.${theme}`)}</span>
            <small>{t("Coach.Trends.Errors", { count: errors })}</small>
            <b>{Math.round(share * 100)} %</b>
            <Bar share={share} />
          </span>
        </li>
      ))}
    </Section>
  );
}

function Bar({ share, strong = false }: { share: number; strong?: boolean }) {
  return (
    <span className={classes.track} aria-hidden>
      <span
        className={strong ? classes.strong : undefined}
        style={{ width: `${(100 * share).toFixed(1)}%` }}
      />
    </span>
  );
}
