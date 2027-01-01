import { MantineProvider } from "@mantine/core";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import type { Tab } from "@/utils/tabs";
import type { Explanation, StoredExplanation } from "../contract";
import { ExplainPanel } from "../ExplainPanel";
import { coachLevelAtom } from "../explain";
import { boardPreviewAtom } from "../preview";
import colleEs from "./fixtures/colle-es.json";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { explainMove, state } = vi.hoisted(() => ({
  explainMove: vi.fn(),
  state: { game: "settingUp", rival: "human" },
}));
vi.mock("@/bindings", () => ({ commands: { explainMove }, events: {} }));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "es-ES" }, t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return {
    enginesAtom: atom([{ type: "local", name: "Stockfish", version: "17", path: "/sf" }]),
    moveNotationTypeAtom: atom("letters"),
    currentPuzzleAtom: atom(0),
    currentTabAtom: atom(undefined),
    currentGameStateAtom: atom(() => state.game),
    currentPlayersAtom: atom(() => ({ white: { type: "human" }, black: { type: state.rival } })),
    isCompactLayoutAtom: atom(false),
  };
});

const explanation = colleEs as unknown as Explanation;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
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
  state.game = "settingUp";
  state.rival = "human";
  explainMove.mockReset();
});

async function render(type: Tab["type"], result: Partial<StoredExplanation> = {}) {
  explainMove.mockResolvedValue({
    status: "ok",
    data: { id: 1, explanation, reasonFound: true, doubtful: false, ...result },
  });
  const tree = createTreeStore();
  tree.getState().setFen(explanation.request.fen);
  tree.getState().makeMove({ payload: "h3" });
  const atoms = createStore();
  const container = document.createElement("div");
  document.body.append(container);
  const tab: Tab = { name: "", value: "tab", type, gameOrigin: { kind: "none" } };
  const swr = new Map();
  const root = createRoot(container);
  onTestFinished(() => act(async () => root.unmount()));
  /** Como al pasar de sencillo a experto: otra distribución monta otro panel. */
  const mount = (layout: string) =>
    act(async () =>
      root.render(
        <MantineProvider>
          <Provider store={atoms}>
            <SWRConfig value={{ provider: () => swr }}>
              <TreeStateContext.Provider value={tree}>
                <ExplainPanel key={layout} tab={tab} />
              </TreeStateContext.Provider>
            </SWRConfig>
          </Provider>
        </MantineProvider>,
      ),
    );
  await mount("simple");
  const button = (text: string) =>
    [...container.querySelectorAll("button")].find((b) => b.textContent === text)!;
  const click = (text: string) => act(async () => button(text).click());
  return { tree, atoms, container, button, click, mount };
}

const ASK = "Coach.ExplainMove";

test("shows the explanation only when asked, and its moves on the board", async () => {
  const { atoms, container, click } = await render("analysis");
  expect(explainMove).not.toHaveBeenCalled();

  await click(ASK);
  expect(explainMove).toHaveBeenCalledWith(
    "/sf",
    expect.objectContaining({ fen: explanation.request.fen, move: "h2h3" }),
  );
  expect(container.textContent).toContain("Coach.Grade.blunder");
  expect(container.textContent).not.toContain("Coach.NoReason.Title");

  await click("9...e4");
  const preview = atoms.get(boardPreviewAtom)!;
  expect(preview.position?.fen).toContain("/3Pp3/");
  expect(preview.shapes).toHaveLength(2);

  await click("Coach.Preview.Back");
  expect(atoms.get(boardPreviewAtom)?.position).toBeNull();
});

test("drops the explanation when the game moves on", async () => {
  const { tree, atoms, button, click } = await render("analysis");
  await click(ASK);
  await click("9...e4");
  await act(async () => tree.getState().makeMove({ payload: "e4" }));
  expect(atoms.get(boardPreviewAtom)).toBeNull();
  expect(button(ASK)).toBeDefined();
});

test("goes back to asking when the level changes with a line on the board", async () => {
  const { atoms, button, click } = await render("analysis");
  await click(ASK);
  await click("9...e4");
  await act(async () => atoms.set(coachLevelAtom, "beginner"));
  expect(atoms.get(boardPreviewAtom)).toBeNull();
  expect(button(ASK)).toBeDefined();
});

test("keeps the explanation when the layout changes with a line on the board", async () => {
  const { container, click, mount } = await render("analysis");
  await click(ASK);
  await click("9...e4");
  await mount("full");
  expect(container.textContent).toContain("Coach.Grade.blunder");
  expect(explainMove).toHaveBeenCalledTimes(1);
});

test("says when there is no reason and offers both lines", async () => {
  const { container, click } = await render("analysis", {
    reasonFound: false,
    explanation: { ...explanation, sentences: [], facts: [] },
  });
  await click(ASK);
  for (const text of ["Coach.NoReason.Title", "Coach.Line.Best", "Coach.Line.Played"]) {
    expect(container.textContent).toContain(text);
  }
  expect(container.querySelector("textarea, input[type=text]")).toBeNull();
  expect(container.textContent).not.toContain("Coach.Doubtful");
});

test("marks a game against the bot as assisted, and only when asked", async () => {
  state.game = "playing";
  state.rival = "engine";
  const { tree, click } = await render("play");
  expect(tree.getState().headers.other?.Assisted).toBeUndefined();
  await click(ASK);
  expect(tree.getState().headers.other?.Assisted).toBe("1");
});

test("does not mark a game between two people", async () => {
  state.game = "playing";
  const { tree, click } = await render("play");
  await click(ASK);
  expect(tree.getState().headers.other?.Assisted).toBeUndefined();
});

test("does not give away an unsolved puzzle", async () => {
  sessionStorage.setItem("tab-puzzles", JSON.stringify([{ completion: "incomplete" }]));
  const { container, button } = await render("puzzles");
  expect(button(ASK).disabled).toBe(true);
  expect(container.textContent).toContain("Coach.Unsolved");
});

test("does not call the second option the best move", async () => {
  const best = { ...explanation, verdict: { ...explanation.verdict, grade: "best" as const } };
  const { container, click } = await render("analysis", { explanation: best });
  await click(ASK);
  const text = container.textContent!;
  expect(text).not.toContain("Coach.Line.Best");
  expect(text.indexOf("Coach.Line.Played")).toBeGreaterThan(-1);
  expect(text.indexOf("Coach.Line.Second")).toBeGreaterThan(text.indexOf("Coach.Line.Played"));
});
