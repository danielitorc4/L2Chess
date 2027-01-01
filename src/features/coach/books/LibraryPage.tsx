import { Alert, type ComboboxItem, type OptionsFilter, Select } from "@mantine/core";
import cx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "../coach.tokens.css";
import type { Language, Level, ReadingStatus } from "../contract";
import { coachLanguage } from "../explain";
import shared from "../GamesPage.module.css";
import { BookDetail } from "./BookDetail";
import { BOOKS, type Book, editionFor, type Topic } from "./catalog";
import classes from "./LibraryPage.module.css";
import { useReadings } from "./readings";

type Filters = {
  topic: Topic | null;
  level: Level | null;
  language: Language | null;
  author: string | null;
  status: ReadingStatus | null;
};

const NO_FILTERS: Filters = {
  topic: null,
  level: null,
  language: null,
  author: null,
  status: null,
};
const LEVELS: Level[] = ["beginner", "intermediate", "advanced"];
const LANGUAGES: Language[] = ["es", "en"];
const STATUSES: ReadingStatus[] = ["pending", "reading", "read"];
const TOPICS = [...new Set(BOOKS.flatMap((book) => book.topics))];
const AUTHORS = [
  ...new Set(BOOKS.flatMap((book) => book.authors.map((author) => author.name))),
].toSorted((a, b) => a.localeCompare(b));

/** Sin tildes ni mayúsculas: «muller» encuentra «Müller». */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const searchOptions: OptionsFilter = ({ options, search }) =>
  (options as ComboboxItem[]).filter(({ label }) => plain(label).includes(plain(search)));

export function LibraryPage() {
  const { t, i18n } = useTranslation();
  const { readings, error } = useReadings();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const titleOf = (book: Book) =>
    editionFor(book, filters.language ?? coachLanguage(i18n.language)).title;
  const books = BOOKS.filter(
    (book) =>
      (!filters.topic || book.topics.includes(filters.topic)) &&
      (!filters.level || book.levels.includes(filters.level)) &&
      (!filters.language || book.editions.some((e) => e.language === filters.language)) &&
      (!filters.author || book.authors.some((author) => author.name === filters.author)) &&
      (!filters.status || readings.get(book.id)?.status === filters.status),
  ).toSorted((a, b) => titleOf(a).localeCompare(titleOf(b)));
  // Sigue abierto aunque deje de cumplir los filtros, por ejemplo al marcarlo como leído.
  const selected = BOOKS.find((book) => book.id === selectedId);

  const filter = <K extends keyof Filters>(
    key: K,
    values: NonNullable<Filters[K]>[],
    label: (value: NonNullable<Filters[K]>) => string,
  ) => (
    <Select
      size="xs"
      w={170}
      clearable
      searchable
      selectFirstOptionOnChange
      filter={searchOptions}
      nothingFoundMessage={t("Coach.Library.NoOption")}
      // Con algo ya elegido, lo que se escriba lo sustituye en vez de añadirse detrás.
      onClick={(event) => event.currentTarget.select()}
      label={t(`Coach.Library.Filter.${key}`)}
      placeholder={t("Coach.Library.All")}
      data={values.map((value) => ({ value, label: label(value) }))}
      value={filters[key]}
      onChange={(value) => setFilters({ ...filters, [key]: value })}
    />
  );

  return (
    <div className={shared.page}>
      <header className={shared.header}>
        <h1>{t("SideBar.Library")}</h1>
      </header>
      <div className={classes.filters}>
        {filter("topic", TOPICS, (topic) => t(`Coach.Library.Topic.${topic}`))}
        {filter("level", LEVELS, (level) => t(`Coach.Level.${level}`))}
        {filter("language", LANGUAGES, (language) => t(`Coach.Library.Language.${language}`))}
        {filter("author", AUTHORS, (author) => author)}
        {filter("status", STATUSES, (status) => t(`Coach.Library.Status.${status}`))}
        <span className={classes.count} role="status">
          {t("Coach.Library.Count", { count: books.length })}
        </span>
      </div>
      {error && (
        <Alert color="red" title={t("Coach.Library.ReadingsUnavailable")}>
          {error.message}
        </Alert>
      )}
      <div className={shared.columns}>
        {books.length === 0 ? (
          <div className={shared.empty}>
            <p>{t("Coach.Library.Empty")}</p>
          </div>
        ) : (
          <ul className={shared.list} aria-label={t("SideBar.Library")}>
            {books.map((book) => (
              <li key={book.id}>
                <BookRow
                  book={book}
                  language={filters.language}
                  status={readings.get(book.id)?.status ?? null}
                  selected={book === selected}
                  onSelect={() => setSelectedId(book.id)}
                />
              </li>
            ))}
          </ul>
        )}
        {selected ? (
          <BookDetail key={selected.id} book={selected} />
        ) : (
          <div className={shared.empty}>
            <p>{t("Coach.Library.Choose")}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function BookRow({
  book,
  language,
  status,
  selected,
  onSelect,
}: {
  book: Book;
  /** El del filtro; sin él, el de la app. */
  language: Language | null;
  status: ReadingStatus | null;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t, i18n } = useTranslation();
  const edition = editionFor(book, language ?? coachLanguage(i18n.language));
  const details = [
    book.authors.map((author) => author.name).join(", "),
    book.opening
      ? t(`Coach.Library.Opening.${book.opening}`)
      : t(`Coach.Library.Topic.${book.topics[0]}`),
    LANGUAGES.filter((language) => book.editions.some((e) => e.language === language))
      .map((language) => t(`Coach.Library.Language.${language}`))
      .join(" / "),
  ];
  return (
    <button
      type="button"
      className={cx(shared.row, selected && shared.selected)}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span className={shared.names}>
        <b>{edition.title}</b>
        <small>{details.join(" · ")}</small>
      </span>
      {status && <span className={shared.state}>{t(`Coach.Library.Status.${status}`)}</span>}
    </button>
  );
}
