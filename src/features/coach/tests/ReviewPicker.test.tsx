import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type { ImportedGame, Order } from "../games";
import { ReviewPicker } from "../ReviewPicker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  weight: [] as unknown[],
  recent: [] as unknown[],
  choose: vi.fn(),
}));
vi.mock("../games", () => ({
  useReviewable: (order: Order) => mocks[order],
  useReviewEstimate: () => ({ seconds: 60, measured: true }),
  chooseReviews: mocks.choose,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "es-ES" }, t: (key: string) => key }),
}));

const game = (key: string, type = "pending") =>
  ({
    key,
    source: "lichess",
    player: "white",
    game: { white: "Ana", black: key, time_control: "600" },
    review: { type },
  }) as ImportedGame;

async function openPicker() {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  mocks.choose.mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await act(async () =>
    root.render(
      <MantineProvider env="test">
        <ReviewPicker />
      </MantineProvider>,
    ),
  );
  await act(async () => container.querySelector("button")!.click());
}

const boxes = () => [...document.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
const checked = () => boxes().map((box) => box.checked);
const apply = () =>
  act(async () => document.querySelector<HTMLElement>("button[type=submit]")!.click());
const chosen = () => mocks.choose.mock.calls[0][0].map(({ key }: ImportedGame) => key);

test("marks by duration or by date, and any game can be marked by hand", async () => {
  const games = Array.from({ length: 12 }, (_, i) => game(`g${i}`));
  mocks.weight = games;
  mocks.recent = games.toReversed();
  await openPicker();
  expect(checked()).toEqual([...Array(10).fill(true), false, false]);

  await act(async () => boxes()[0].click());
  await act(async () => boxes()[11].click());
  expect(checked()).toEqual([false, ...Array(9).fill(true), false, true]);

  // Cambiar el criterio vuelve a marcar las mismas, pero las primeras del nuevo orden.
  await act(async () =>
    document.querySelector<HTMLElement>('input[type=radio][value="recent"]')!.click(),
  );
  expect(checked()).toEqual([...Array(10).fill(true), false, false]);
  await apply();
  expect(chosen()).toEqual(
    games
      .toReversed()
      .slice(0, 10)
      .map(({ key }) => key),
  );
});

test("opens with what is already queued, and can empty the queue", async () => {
  mocks.weight = mocks.recent = [game("a"), game("b", "queued"), game("c")];
  await openPicker();
  expect(checked()).toEqual([false, true, false]);
  await act(async () => boxes()[1].click());
  await apply();
  expect(chosen()).toEqual([]);
});
