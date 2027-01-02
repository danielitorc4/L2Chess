import { useTranslation } from "react-i18next";
import { coachLanguage } from "../../explain";
import { ReportText } from "../../reports/ReportButton";
import type { Idea } from "./card";
import { CardText } from "./CardText";
import classes from "./openings.module.css";

/** El porqué de `move` (UCI), jugada en `fen`, de la ficha de su apertura. */
export function OpeningIdea({ idea, fen, move }: { idea: Idea; fen: string; move: string }) {
  const { t, i18n } = useTranslation();
  const language = coachLanguage(i18n.language);
  return (
    <section className={classes.idea}>
      <h3>
        {t("Coach.Opening.Idea")}
        <small>{t("Coach.Opening.WrittenByAi")}</small>
      </h3>
      <p>
        <CardText text={idea} language={language} />
      </p>
      <footer>
        <ReportText
          subject={{
            kind: "idea",
            fen,
            move,
            language,
            text: idea[language],
            level: null,
            grade: null,
            lines: null,
          }}
        />
      </footer>
    </section>
  );
}
