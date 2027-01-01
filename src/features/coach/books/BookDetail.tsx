import { Alert, Button, SegmentedControl, Textarea } from "@mantine/core";
import { IconExternalLink, IconHistory } from "@tabler/icons-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import type { ReadingStatus } from "../contract";
import { coachLanguage } from "../explain";
import shared from "../GamesPage.module.css";
import { type Book, editionFor, outdatedSince } from "./catalog";
import classes from "./LibraryPage.module.css";
import { useReading, useReadings } from "./readings";

const STATUSES: (ReadingStatus | "none")[] = ["none", "pending", "reading", "read"];

export function BookDetail({ book }: { book: Book }) {
  const { t, i18n } = useTranslation();
  const { loaded } = useReadings();
  const { reading, update, saveError } = useReading(book.id);
  const outdated = outdatedSince(book);
  return (
    <section className={shared.detail}>
      <div>
        <h2>{editionFor(book, coachLanguage(i18n.language)).title}</h2>
        <p>
          {book.authors
            .map(({ name, title }) =>
              title ? `${name} (${t(`Coach.Library.Title.${title}`)})` : name,
            )
            .join(", ")}
        </p>
      </div>
      <dl className={classes.facts}>
        <dt>{t("Coach.Library.Filter.topic")}</dt>
        <dd>
          {book.topics.map((topic) => t(`Coach.Library.Topic.${topic}`)).join(", ")}
          {book.opening && `: ${t(`Coach.Library.Opening.${book.opening}`)}`}
        </dd>
        <dt>{t("Coach.Library.Filter.level")}</dt>
        <dd>{book.levels.map((level) => t(`Coach.Level.${level}`)).join(", ")}</dd>
      </dl>

      {outdated !== null && (
        <Alert
          className={classes.outdated}
          color="yellow"
          icon={<IconHistory size="1.125rem" />}
          title={t("Coach.Library.Outdated.Title", { year: outdated })}
        >
          {t("Coach.Library.Outdated.Text")}
        </Alert>
      )}

      <div>
        <h3>{t("Coach.Library.Editions")}</h3>
        <ul className={classes.editions}>
          {book.editions.map((edition) => (
            <li key={edition.source}>
              <span>
                <b>{edition.title}</b>
                <small>
                  {[
                    t(`Coach.Library.Language.${edition.language}`),
                    edition.publisher,
                    edition.year,
                    edition.isbn && `ISBN ${edition.isbn}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <Button
                size="xs"
                variant="default"
                rightSection={<IconExternalLink size="1rem" />}
                onClick={() => void openUrl(edition.source)}
              >
                {t(edition.free ? "Coach.Library.ReadFree" : "Coach.Library.See")}
              </Button>
            </li>
          ))}
        </ul>
      </div>

      <div className={classes.reading}>
        <h3>{t("Coach.Library.MyReading")}</h3>
        <SegmentedControl
          size="xs"
          disabled={!loaded}
          aria-label={t("Coach.Library.Filter.status")}
          data={STATUSES.map((value) => ({ value, label: t(`Coach.Library.Status.${value}`) }))}
          value={reading.status ?? "none"}
          onChange={(value) =>
            update({ status: value === "none" ? null : (value as ReadingStatus) })
          }
        />
        <Textarea
          label={t("Coach.Library.Notes")}
          disabled={!loaded}
          rows={5}
          resize="vertical"
          value={reading.notes}
          onChange={(event) => update({ notes: event.currentTarget.value })}
        />
        {saveError && (
          <Alert color="red" title={t("Coach.Library.SaveFailed")}>
            {saveError}
          </Alert>
        )}
      </div>
    </section>
  );
}
