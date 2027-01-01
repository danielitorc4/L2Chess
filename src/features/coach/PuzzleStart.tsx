import { Button, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";

/** Qué hacer en Ejercicios cuando todavía no hay ninguno en el tablero. */
export function PuzzleStart({
  installed,
  selected,
  onInstall,
  onStart,
}: {
  installed: boolean;
  selected: boolean;
  onInstall: () => void;
  onStart: () => void;
}) {
  const { t } = useTranslation();

  if (!installed) {
    return (
      <Stack gap="xs" mb="sm" align="flex-start">
        <Text size="sm">{t("Coach.Puzzles.Install")}</Text>
        <Button onClick={onInstall}>{t("Coach.Puzzles.InstallAction")}</Button>
      </Stack>
    );
  }
  if (!selected) {
    return (
      <Text size="sm" mb="sm">
        {t("Coach.Puzzles.Select")}
      </Text>
    );
  }
  return (
    <Stack gap="xs" mb="sm" align="flex-start">
      <Text size="sm">{t("Coach.Puzzles.Solve")}</Text>
      <Button onClick={onStart}>{t("Puzzle.NewPuzzle")}</Button>
    </Stack>
  );
}
