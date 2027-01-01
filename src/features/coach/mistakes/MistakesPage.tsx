import { useTranslation } from "react-i18next";
import "../coach.tokens.css";
import classes from "./MistakesPage.module.css";

export function MistakesPage() {
  const { t } = useTranslation();
  return (
    <div className={classes.page}>
      <h1>{t("SideBar.Mistakes")}</h1>
      {/* La práctica de hoy va aquí. */}
      {/* Las tendencias van aquí: <TrendsPanel /> */}
    </div>
  );
}
