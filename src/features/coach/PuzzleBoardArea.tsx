import { Box, Button, Group, Switch } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useAtom } from "jotai";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { jumpToNextPuzzleAtom } from "@/state/atoms";

const CONTROLS_HEIGHT = 48;

/** El tablero de Ejercicios con sus botones justo debajo, también en ventanas bajas. */
export function PuzzleBoardArea({
  children,
  onPrevious,
  onNext,
}: {
  children: ReactNode;
  /** Sin función, el botón sale desactivado. */
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const { t } = useTranslation();
  const { ref, height } = useElementSize();
  const [jump, setJump] = useAtom(jumpToNextPuzzleAtom);

  return (
    <Box h="100%" ref={ref}>
      <Box maw={Math.max(height - CONTROLS_HEIGHT, 0)}>
        <Box style={{ aspectRatio: 1 }}>{children}</Box>
        <Group h={CONTROLS_HEIGHT} gap="xs" wrap="nowrap" align="flex-end">
          <Button
            variant="default"
            leftSection={<IconChevronLeft size="1rem" />}
            disabled={!onPrevious}
            onClick={onPrevious}
          >
            {t("Coach.Puzzles.Previous")}
          </Button>
          <Button
            rightSection={<IconChevronRight size="1rem" />}
            disabled={!onNext}
            onClick={onNext}
          >
            {t("Coach.Puzzles.Next")}
          </Button>
          <Switch
            ml="auto"
            mb={8}
            label={t("Coach.Puzzles.AutoNext")}
            checked={jump}
            onChange={(event) => setJump(event.currentTarget.checked)}
          />
        </Group>
      </Box>
    </Box>
  );
}
