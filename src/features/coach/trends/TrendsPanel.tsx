import { Alert, Loader } from "@mantine/core";
import type { TFunction } from "i18next";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "../coach.tokens.css";
import { gameWeight, type Pace } from "../games/pace";
import {
  averageWeight,
  byTime,
  type ClockLeft,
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

/** En qué falla más el usuario, con las partidas ya analizadas. */
export function TrendsPanel() {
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
        <TrendsView games={games} />
      )}
    </section>
  );
}

function TrendsView({ games }: { games: TrendGame[] }) {
  const { t, i18n } = useTranslation();
  const paces = useMemo(() => groupByPace(games), [games]);
  const [scope, setScope] = useState<Pace | "all">("all");
  const shown = useMemo(
    () =>
      scope === "all"
        ? findTrends(games, byTime)
        : findTrends(games.filter(({ pace }) => pace === scope)),
    [games, scope],
  );

  const number = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const weight = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const weightOf = (control: string) => weight.format(gameWeight(control));
  const paceName = (pace: Pace) => t(`Coach.Trends.Pace.${pace}`);
  const openingName = ({ name, side }: OpeningKey) => t(`Coach.Trends.With.${side}`, { name });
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
  const findings = [
    ...shown.phases.map((phase) => ({ ...phase, where: t(`Coach.Phase.${phase.key}`) })),
    ...shown.clocks.map((clock) => ({ ...clock, where: clockName(clock.key, t) })),
    ...shown.openings.map((opening) => ({ ...opening, where: openingName(opening.key) })),
  ].flatMap(({ where, rate, worseThan }) =>
    rate === null || worseThan === null
      ? []
      : t("Coach.Trends.Finding", {
          where,
          rate: number.format(rate),
          rest: number.format(worseThan),
        }),
  );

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
              thirty: weightOf("1800"),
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
          <div className={classes.findings}>
            <h3>{t("Coach.Trends.Findings")}</h3>
            {findings.length === 0 && <p>{t("Coach.Trends.NoFindings")}</p>}
            <ul>
              {findings.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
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
