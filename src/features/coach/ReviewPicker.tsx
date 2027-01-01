import {
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  ScrollArea,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { IconListCheck } from "@tabler/icons-react";
import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDuration } from "./format";
import { GameNames } from "./GameNames";
import classes from "./GamesPage.module.css";
import { chooseReviews, type Order, useReviewable, useReviewEstimate } from "./games";

/** Las que se marcan al abrir si no hay ninguna en cola. */
const DEFAULT_COUNT = 10;

const orderAtom = atomWithStorage<Order>("coach-review-order", "weight");

/** Elige qué partidas se analizan, a mano o por un criterio, y dice lo que tardaría. */
export function ReviewPicker() {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const close = () => setOpened(false);
  return (
    <>
      <Button
        size="xs"
        variant="default"
        leftSection={<IconListCheck size="1rem" />}
        onClick={() => setOpened(true)}
      >
        {t("Coach.Picker.Title")}
      </Button>
      <Modal opened={opened} onClose={close} title={t("Coach.Picker.Title")} size="lg">
        <PickerForm onDone={close} />
      </Modal>
    </>
  );
}

function PickerForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [order, setOrder] = useAtom(orderAtom);
  const games = useReviewable(order);
  const [queued] = useState(() => games.filter(({ review }) => review.type === "queued"));
  // Nulo: las `count` primeras. En cuanto se toca una a mano, mandan las marcas.
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [marks, setMarks] = useState<ReadonlySet<string> | null>(
    queued.length > 0 ? new Set(queued.map(({ key }) => key)) : null,
  );
  const marked = marks ? games.filter(({ key }) => marks.has(key)) : games.slice(0, count);
  const { seconds, measured } = useReviewEstimate(marked);

  const toggle = (key: string) => {
    const next = new Set(marked.map((game) => game.key));
    if (!next.delete(key)) next.add(key);
    setMarks(next);
  };
  const markFirst = (value: number) => {
    setCount(value);
    setMarks(null);
  };

  if (games.length === 0) return <Text>{t("Coach.Picker.Nothing")}</Text>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        chooseReviews(marked, games);
        onDone();
      }}
    >
      <Stack gap="sm">
        <Group align="flex-end" gap="md">
          <NumberInput
            label={t("Coach.Picker.Count")}
            value={marks ? marked.length : count}
            onChange={(value) => markFirst(Number(value) || 0)}
            min={0}
            max={games.length}
            clampBehavior="strict"
            allowDecimal={false}
            w={140}
          />
          <SegmentedControl
            aria-label={t("Coach.Picker.Order")}
            value={order}
            onChange={(value) => {
              setOrder(value as Order);
              markFirst(marked.length);
            }}
            data={[
              { value: "weight", label: t("Coach.Picker.Weight") },
              { value: "recent", label: t("Coach.Picker.Recent") },
            ]}
          />
        </Group>
        <Text size="sm" c="dimmed">
          {order === "weight" ? t("Coach.Picker.Weight.Text") : t("Coach.Picker.Recent.Text")}
        </Text>
        <ScrollArea h={320} type="auto" offsetScrollbars>
          <ul className={classes.picker} aria-label={t("SideBar.Games")}>
            {games.map((game) => (
              <li key={game.key}>
                <Checkbox
                  checked={marked.includes(game)}
                  onChange={() => toggle(game.key)}
                  label={<GameNames imported={game} />}
                />
              </li>
            ))}
          </ul>
        </ScrollArea>
        <Text size="sm" role="status">
          {marked.length === 0
            ? t("Coach.Picker.None")
            : t("Coach.Picker.Estimate", { time: formatDuration(seconds) })}{" "}
          {marked.length > 0 && !measured && t("Coach.Picker.NotMeasured")}
        </Text>
        <Text size="xs" c="dimmed">
          {t("Coach.Picker.Later")}
        </Text>
        <Button type="submit" disabled={marked.length === 0 && queued.length === 0}>
          {marked.length === 0
            ? t("Coach.Picker.Clear")
            : t("Coach.Picker.Apply", { count: marked.length })}
        </Button>
      </Stack>
    </form>
  );
}
