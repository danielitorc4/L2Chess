import { useTranslation } from "react-i18next";
import "../coach.tokens.css";
import { TrendsPanel } from "../trends/TrendsPanel";
import classes from "./MistakesPage.module.css";

export function MistakesPage() {
  const { t } = useTranslation();
  return (
    <div className={classes.page}>
      <h1>{t("SideBar.Mistakes")}</h1>
      {/* La práctica de hoy va aquí. */}
      <TrendsPanel />
    </div>
  );
}
