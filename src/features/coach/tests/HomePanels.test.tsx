import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { gameWeight } from "../games/pace";
import { LatestGames, PracticeSummary } from "../HomePanels";
import { game, moves } from "../trends/tests/games";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { openGame, state } = vi.hoisted(() => ({
  openGame: vi.fn(),
  state: {
    games: [] as unknown[],
    queue: {
      exercises: [] as unknown[],
      openings: [] as unknown[],
      waiting: 0,
      nextDue: null as string | null,
    },
    trends: [] as unknown[],
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "es-ES" },
    t: (key: string, data?: object) => (data ? `${key} ${JSON.stringify(data)}` : key),
  }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("../games", () => ({
  useImportedGames: () => ({ games: state.games, isLoading: false }),
}));
vi.mock("../openGame", () => ({ useOpenGame: () => openGame }));
vi.mock("../mistakes/useStudyQueue", () => ({ useStudyQueue: () => ({ data: state.queue }) }));
vi.mock("../trends/useTrendGames", () => ({ useTrendGames: () => ({ games: state.trends }) }));
vi.mock("../games/notes", () => ({}));
vi.mock("../games/pgn", () => ({}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

async function mount(children: ReactNode) {
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () => root.render(<MantineProvider>{children}</MantineProvider>));
  return container;
}

test("the latest games open on the board from the player's side", async () => {
  state.games = Array.from({ length: 20 }, (_, index) => ({
    key: `game-${index}`,
    source: "lichess",
    player: "black",
    game: { white: `Rival ${index}`, black: "Ana", result: "0-1" },
    review: { type: "pending" },
  }));
  const container = await mount(<LatestGames />);
  const rows = container.querySelectorAll("button");
  expect(rows).toHaveLength(12);
  await act(async () => rows[1].click());
  expect(openGame).toHaveBeenCalledWith(state.games[1], "black");
});

test("without games, it offers to connect an account", async () => {
  state.games = [];
  const container = await mount(<LatestGames />);
  expect(container.querySelector("a")?.getAttribute("href")).toBe("/accounts");
});

test("shows today's exercises and the most frequent mistake", async () => {
  state.queue = {
    exercises: [{ card: {} }],
    openings: [{ card: null }],
    waiting: 3,
    nextDue: null,
  };
  state.trends = [];
  expect((await mount(<PracticeSummary />)).textContent).toContain("Coach.Home.PatternPending");

  state.trends = Array.from({ length: 20 }, () =>
    game([...moves(20), ...moves(1, { error: "missedTactic" })], {
      pace: "rapid",
      weight: gameWeight("600"),
    }),
  );
  const text = (await mount(<PracticeSummary />)).textContent;
  expect(text).toContain('Coach.Practice.Today {"count":2}');
  expect(text).toContain('{"reviews":1,"fresh":1}');
  expect(text).toContain('{"theme":"Coach.Trends.Theme.missedTactic","share":100}');
});
