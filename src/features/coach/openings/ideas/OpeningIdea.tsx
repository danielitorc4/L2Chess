import { useTranslation } from "react-i18next";
import { coachLanguage } from "../../explain";
import type { Idea } from "./card";
import { CardText } from "./CardText";
import classes from "./openings.module.css";

/** El porqué de la última jugada, de la ficha de su apertura. */
export function OpeningIdea({ idea }: { idea: Idea }) {
  const { t, i18n } = useTranslation();
  return (
    <section className={classes.idea}>
      <h3>
        {t("Coach.Opening.Idea")}
        <small>{t("Coach.Opening.WrittenByAi")}</small>
      </h3>
      <p>
        <CardText text={idea} language={coachLanguage(i18n.language)} />
      </p>
    </section>
  );
}
