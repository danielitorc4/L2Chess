import { Button, NumberInput, Popover, Stack, Text } from "@mantine/core";
import { IconListSearch } from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDuration } from "./format";
import { MAX_REVIEW_LIMIT, setReviewLimit, useReviewEstimate, useReviewLimit } from "./games";

/** Cuántas partidas se analizan solas. Dice lo que tardaría antes de aplicarlo. */
export function ReviewLimit() {
  const { t } = useTranslation();
  const limit = useReviewLimit();
  const [opened, setOpened] = useState(false);
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" withArrow trapFocus>
      <Popover.Target>
        <Button
          size="xs"
          variant="default"
          leftSection={<IconListSearch size="1rem" />}
          onClick={() => setOpened((current) => !current)}
        >
          {t("Coach.Limit.Button", { count: limit })}
        </Button>
      </Popover.Target>
      <Popover.Dropdown maw={320}>
        <LimitForm limit={limit} onDone={() => setOpened(false)} />
      </Popover.Dropdown>
    </Popover>
  );
}

function LimitForm({ limit, onDone }: { limit: number; onDone: () => void }) {
  const { t } = useTranslation();
  const [count, setCount] = useState(limit);
  const { games, seconds, measured } = useReviewEstimate(count);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setReviewLimit(count);
        onDone();
      }}
    >
      <Stack gap="sm">
        <NumberInput
          label={t("Coach.Limit.Label")}
          description={t("Coach.Limit.Text")}
          value={count}
          onChange={(value) => setCount(Number(value) || 0)}
          min={0}
          max={MAX_REVIEW_LIMIT}
          step={10}
          clampBehavior="strict"
          allowDecimal={false}
        />
        <Text size="sm" role="status">
          {games === 0
            ? t("Coach.Limit.Nothing")
            : t("Coach.Limit.Estimate", { count: games, time: formatDuration(seconds) })}
        </Text>
        {games > 0 && !measured && (
          <Text size="xs" c="dimmed">
            {t("Coach.Limit.NotMeasured")}
          </Text>
        )}
        <Button type="submit">{t("Coach.Limit.Apply")}</Button>
      </Stack>
    </form>
  );
}
