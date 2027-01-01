import { Alert, Loader } from "@mantine/core";
import type { TFunction } from "i18next";
import { type ReactNode, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import "../coach.tokens.css";
import {
  type ClockLeft,
  type Group,
  MIN_GAMES,
  type OpeningKey,
  type Pace,
  paces as groupByPace,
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
  const [chosen, setChosen] = useState<Pace | "all" | null>(null);
  const scope = chosen ?? defaultScope(paces);
  const shown = useMemo(
    () => findTrends(scope === "all" ? games : games.filter(({ pace }) => pace === scope)),
    [games, scope],
  );

  const number = new Intl.NumberFormat(i18n.language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const paceName = (pace: Pace) => t(`Coach.Trends.Pace.${pace}`);
  const openingName = ({ name, side }: OpeningKey) => t(`Coach.Trends.With.${side}`, { name });
  // La misma escala en todas las barras, para poder compararlas.
  const max = Math.max(
    ...[...paces, ...shown.phases, ...shown.clocks, ...shown.openings].map(({ rate }) => rate ?? 0),
  );
  const row = (group: Group<unknown>, label: string) => (
    <RateRow group={group} label={label} max={max} format={number.format} />
  );
  // Cada barra roja tiene aquí su frase: el color no es lo único que lo dice.
  const findings = [
    ...paces.map((pace) => ({ ...pace, where: paceName(pace.key) })),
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
        {paces.length > 1 && (
          <label className={classes.choice}>
            <input
              type="radio"
              name="coach-trends-pace"
              checked={scope === "all"}
              onChange={() => setChosen("all")}
            />
            <span>{t("Coach.Trends.Pace.all")}</span>
          </label>
        )}
        {paces.map((pace) => (
          <label className={classes.choice} key={pace.key}>
            <input
              type="radio"
              name="coach-trends-pace"
              checked={scope === pace.key}
              onChange={() => setChosen(pace.key)}
            />
            {row(pace, paceName(pace.key))}
          </label>
        ))}
      </fieldset>

      {scope === "all" && paces.length > 1 && (
        <p className={classes.warning}>
          {t("Coach.Trends.Mixed", {
            paces: new Intl.ListFormat(i18n.language).format(
              paces.map(({ key, games }) => `${paceName(key)} (${games})`),
            ),
          })}
        </p>
      )}

      {shown.games < MIN_GAMES ? (
        <p>{t("Coach.Trends.Missing", { count: MIN_GAMES - shown.games })}</p>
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
                  {t("Coach.Trends.OtherOpenings", {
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

/** El ritmo más jugado, para no mezclar. Si ninguno llega al mínimo, todos. */
function defaultScope(paces: Group<Pace>[]): Pace | "all" {
  const most = paces.reduce((a, b) => (b.games > a.games ? b : a));
  return most.rate === null ? "all" : most.key;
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
  group: { games, moves, errors, rate, worseThan },
  label,
  max,
  format,
}: {
  group: Group<unknown>;
  label: string;
  max: number;
  format: (value: number) => string;
}) {
  const { t } = useTranslation();
  return (
    <span
      className={classes.row}
      title={`${t("Coach.Trends.Errors", { count: errors })} · ${t("Coach.Trends.Moves", { count: moves })}`}
    >
      <span>{label}</span>
      <small>
        {rate === null
          ? t("Coach.Trends.Missing", { count: MIN_GAMES - games })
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
