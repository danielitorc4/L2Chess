import { MantineProvider } from "@mantine/core";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import type { Tab } from "@/utils/tabs";
import { StudyPanel } from "../StudyPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { evaluateMoves } = vi.hoisted(() => ({ evaluateMoves: vi.fn() }));
vi.mock("@/bindings", () => ({
  commands: {
    evaluateMoves,
    storedOpening: async () => ({
      status: "ok",
      data: {
        fetchedAt: new Date().toISOString(),
        moves: [
          { san: "e5", white: 30, draws: 10, black: 20 },
          { san: "c5", white: 15, draws: 5, black: 20 },
        ],
      },
    }),
    getOpeningFromFens: async () => ({ status: "ok", data: "King's Pawn Game" }),
  },
  events: {},
}));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("@/utils/db", () => ({ getDatabases: async () => [] }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "es-ES" }, t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("../../ExplainPanel", () => ({ ExplainPanel: () => "explain panel" }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return {
    enginesAtom: atom([{ type: "local", name: "Stockfish", version: "17", path: "/sf" }]),
    moveNotationTypeAtom: atom("letters"),
    sessionsAtom: atom([]),
    referenceDbAtom: atom(null),
  };
});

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
  evaluateMoves.mockReset();
});

async function render(type: Tab["type"]) {
  const tree = createTreeStore();
  tree.getState().makeMove({ payload: "e4" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <MantineProvider>
        <Provider store={createStore()}>
          <SWRConfig value={{ provider: () => new Map() }}>
            <TreeStateContext.Provider value={tree}>
              <StudyPanel tab={{ name: "", value: "tab", type, gameOrigin: { kind: "none" } }} />
            </TreeStateContext.Provider>
          </SWRConfig>
        </Provider>
      </MantineProvider>,
    ),
  );
  return { tree, container };
}

test("the opening view shows what is played, its results and the engine's opinion", async () => {
  // El motor habla desde quien mueve, aquí las negras.
  evaluateMoves.mockResolvedValue({
    status: "ok",
    data: [
      { moves: ["e7e5"], score: { type: "cp", value: -20 }, depth: 20 },
      { moves: ["e7e6"], score: { type: "cp", value: -30 }, depth: 20 },
      { moves: ["c7c5"], score: { type: "cp", value: -40 }, depth: 20 },
    ],
  });
  const { tree, container } = await render("analysis");
  expect(container.textContent).toContain("explain panel");
  const option = container.querySelector<HTMLInputElement>('input[value="opening"]')!;
  await act(async () => option.click());

  await vi.waitFor(() => expect(container.textContent).toContain("+0.2"));
  expect(evaluateMoves).toHaveBeenCalledWith(
    expect.objectContaining({ path: "/sf" }),
    tree.getState().currentNode().fen,
    ["e7e5", "c7c5"],
  );
  expect(container.querySelector("h2")?.textContent).toBe("Apertura de Peón de Rey");
  const rows = [...container.querySelectorAll("tbody tr")].map((row) =>
    [...row.children].map((cell) => cell.textContent),
  );
  expect(rows).toEqual([
    ["e5", "60 %", "501733", "+0.2"],
    ["c5", "40 %", "3850", "+0.4"],
    // La propone el motor, pero no está en las partidas.
    ["e6", "–", "", "+0.3"],
  ]);

  const play = [...container.querySelectorAll("button")].find((b) => b.textContent === "c5")!;
  await act(async () => play.click());
  expect(tree.getState().currentNode().san).toBe("c5");
});

test("the opening view ends with the card of the opening", async () => {
  evaluateMoves.mockResolvedValue({ status: "ok", data: [] });
  const { tree, container } = await render("analysis");
  const option = container.querySelector<HTMLInputElement>('input[value="opening"]')!;
  await act(async () => option.click());
  expect(container.querySelector("article")).toBeNull();

  await act(async () => {
    for (const san of ["e5", "Nf3", "Nc6", "Bb5"]) tree.getState().makeMove({ payload: san });
  });
  expect(container.querySelector("article")?.textContent).toContain("Coach.Opening.Plans");
});

test("there is no opening view while playing", async () => {
  const { container } = await render("play");
  expect(container.textContent).toContain("explain panel");
  expect(container.querySelector("input")).toBeNull();
});
