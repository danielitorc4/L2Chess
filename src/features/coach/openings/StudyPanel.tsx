import { SegmentedControl } from "@mantine/core";
import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useTranslation } from "react-i18next";
import type { Tab } from "@/utils/tabs";
import { ExplainPanel } from "../ExplainPanel";
import { OpeningPanel } from "./OpeningPanel";
import classes from "./openings.module.css";

type View = "explain" | "opening";

const viewAtom = atomWithStorage<View>("coach-study-view", "explain", undefined, {
  getOnInit: true,
});

/** Explicar y la apertura comparten sitio. Jugando o con ejercicios, la apertura sería una chuleta. */
export function StudyPanel({ tab }: { tab: Tab }) {
  const { t } = useTranslation();
  const [view, setView] = useAtom(viewAtom);
  if (tab.type !== "analysis") return <ExplainPanel tab={tab} />;
  return (
    <div className={classes.study}>
      <SegmentedControl
        fullWidth
        size="xs"
        value={view}
        onChange={(value) => setView(value as View)}
        data={[
          { value: "explain", label: t("Coach.Explain") },
          { value: "opening", label: t("Coach.Opening") },
        ]}
      />
      <div className={classes.view}>
        {view === "explain" ? <ExplainPanel tab={tab} /> : <OpeningPanel />}
      </div>
    </div>
  );
}
