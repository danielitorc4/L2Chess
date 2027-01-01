import { Box, SegmentedControl, Text } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import CoresSlider from "@/components/panels/analysis/CoresSlider";
import { formatDuration } from "./format";
import { useReviewSpeed } from "./games";
import { MEMORY_OPTIONS, memoryAtom, threadsAtom } from "./resources";

/** Diez partidas de 40 jugadas, para que se note la diferencia entre opciones. */
const SAMPLE_PLIES = 10 * 80;

export function ThreadsControl() {
  const [threads, setThreads] = useAtom(threadsAtom);
  return (
    // La fila de Ajustes encoge el control antes que el texto.
    <Box flex="none">
      <CoresSlider value={threads} setValue={setThreads} />
    </Box>
  );
}

export function MemoryControl() {
  const [memory, setMemory] = useAtom(memoryAtom);
  return (
    <SegmentedControl
      size="xs"
      flex="none"
      value={String(memory)}
      onChange={(value) => setMemory(Number(value))}
      data={MEMORY_OPTIONS.map((mb) => ({
        value: String(mb),
        label: mb < 1024 ? `${mb} MB` : `${mb / 1024} GB`,
      }))}
    />
  );
}

export function ResourceNotes() {
  const { t } = useTranslation();
  const { speed, measured } = useReviewSpeed();
  return (
    <>
      <Text size="sm" mt="lg" role="status">
        {t("Coach.Resources.Estimate", { time: formatDuration(SAMPLE_PLIES * speed) })}
      </Text>
      {!measured && (
        <Text size="xs" c="dimmed">
          {t("Coach.Picker.NotMeasured")}
        </Text>
      )}
      <Text size="xs" c="dimmed" mt="lg">
        {t("Coach.Resources.LiveAnalysis")} <Link to="/engines">{t("SideBar.Engines")}</Link>
      </Text>
    </>
  );
}
