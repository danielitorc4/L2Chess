import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import type { RepertoireMove } from "../../../contract";
import { RepertoirePage } from "../RepertoirePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { state, saveRepertoireMove, removeRepertoireMove } = vi.hoisted(() => ({
  state: { games: [] as unknown[], trends: { games: [] }, chosen: [] as RepertoireMove[] },
  saveRepertoireMove: vi.fn(),
  removeRepertoireMove: vi.fn(),
}));
vi.mock("@/bindings", () => ({
  commands: {
    repertoire: async () => ({ status: "ok", data: state.chosen }),
    saveRepertoireMove,
    removeRepertoireMove,
    storedOpening: async () => ({ status: "ok", data: null }),
    getOpeningFromFens: async () => ({ status: "ok", data: "Sicilian Defense" }),
    evaluateMoves: async () => ({
      status: "ok",
      data: [{ moves: ["g1f3"], score: { type: "cp", value: 30 }, depth: 20 }],
    }),
  },
  events: {},
}));
vi.mock("@/chessground/Chessground", () => ({ Chessground: () => null }));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "es-ES" },
    t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
  }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("../../../games", () => ({
  useImportedGames: () => ({ games: state.games, isLoading: false }),
}));
vi.mock("../../../trends/useTrendGames", () => ({ useTrendGames: () => state.trends }));
vi.mock("../../../explain", async (original) => ({
  ...(await original<object>()),
  engineAtom: (await import("jotai")).atom({ path: "/sf", threads: 4, memoryMb: 256 }),
}));

beforeEach(() => {
  localStorage.clear();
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
  state.chosen = [];
  saveRepertoireMove.mockReset().mockImplementation(async (_players, move) => {
    state.chosen = [move];
    return { status: "ok", data: null };
  });
  removeRepertoireMove.mockReset().mockImplementation(async () => {
    state.chosen = [];
    return { status: "ok", data: null };
  });
});

const played = (count: number, moves: string) =>
  Array.from({ length: count }, (_, i) => ({
    key: `${moves} ${i}`,
    player: "white",
    game: { moves, time_control: "600", fen: null },
    review: { type: "pending" },
  }));

async function mount(games: unknown[]) {
  state.games = games;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await act(async () =>
    root.render(
      <MantineProvider>
        <SWRConfig value={{ provider: () => new Map() }}>
          <RepertoirePage />
        </SWRConfig>
      </MantineProvider>,
    ),
  );
  const click = async (text: string) => {
    const button = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(text),
    );
    expect(button, text).toBeDefined();
    await act(async () => button!.click());
  };
  return { container, click };
}

test("choosing a proposal closes the gap, and removing it opens it again", async () => {
  const { container, click } = await mount([
    ...played(20, "1. e4 e5 2. Nf3"),
    ...played(1, "1. e4 c5 2. Nc3"),
    ...played(1, "1. e4 c5 2. d4"),
  ]);
  const text = () => container.textContent;
  await vi.waitFor(() => expect(text()).toContain('Coach.Repertoire.Gaps {"count":1}'));
  expect(text()).toContain("1.e4 c5");
  expect(text()).toContain('"covered":90');
  await vi.waitFor(() => expect(text()).toContain("2.♘f3"));
  expect(text()).toContain("Coach.Repertoire.Reason.engine");

  await click("Coach.Repertoire.Choose");
  expect(saveRepertoireMove.mock.calls[0][1]).toEqual({
    position: "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -",
    san: "Nf3",
    line: ["e4", "c5"],
  });
  await vi.waitFor(() => expect(text()).toContain("Coach.Repertoire.GoalReached"));
  expect(text()).not.toContain("Coach.Repertoire.Gaps");

  await click("Coach.Repertoire.Remove");
  await vi.waitFor(() => expect(text()).toContain("Coach.Repertoire.Gaps"));
});

test("says how many games are missing", async () => {
  const { container } = await mount(played(15, "1. e4 e5"));
  await vi.waitFor(() =>
    expect(container.textContent).toContain('Coach.Repertoire.Missing {"count":5}'),
  );
});
