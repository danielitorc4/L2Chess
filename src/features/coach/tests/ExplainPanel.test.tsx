import { MantineProvider } from "@mantine/core";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import type { Tab } from "@/utils/tabs";
import { BoardMark } from "../BoardMark";
import type { Explanation, GameReview, StoredExplanation, Verdict } from "../contract";
import { ExplainPanel } from "../ExplainPanel";
import { coachLevelAtom } from "../explain";
import { boardPreviewAtom } from "../preview";
import { tabReviewsAtom, useReviewedPosition } from "../review";
import colleEs from "./fixtures/colle-es.json";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { explainMove, getGameReview, state } = vi.hoisted(() => ({
  explainMove: vi.fn(),
  getGameReview: vi.fn(),
  state: { game: "settingUp", rival: "human" },
}));
vi.mock("@/bindings", () => ({
  commands: {
    explainMove,
    getGameReview,
    getOpeningFromFen: async () => ({ status: "error", error: "No opening found" }),
  },
  events: {},
}));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "es-ES" }, t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return {
    enginesAtom: atom([{ type: "local", name: "Stockfish", version: "17", path: "/sf" }]),
    sessionsAtom: atom([]),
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

/** La marca de la esquina de la pieza, como en el tablero. */
function Mark() {
  const moveClass = useReviewedPosition("tab")?.moveClass;
  return moveClass && <BoardMark square={0} orientation="white" moveClass={moveClass} />;
}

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
                <Mark />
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
    expect.objectContaining({ path: "/sf" }),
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

/** La jugada del panel, según la pasada rápida y según lo que se explica. */
const good: Verdict = { grade: "good", winChanceBest: 54, winChancePlayed: 53.5 };
const best: Verdict = { grade: "best", winChanceBest: 54, winChancePlayed: 54 };
const inaccuracy: Verdict = { grade: "inaccuracy", winChanceBest: 54, winChancePlayed: 48 };

test.each([
  ["better", good, "excellent", best, "best"],
  ["worse", best, "best", inaccuracy, "inaccuracy"],
])("board and panel agree when the move turns out %s", async (_, quick, before, deep, after) => {
  let verdict = quick;
  getGameReview.mockImplementation(async () => ({
    status: "ok",
    data: {
      mistakes: [],
      moves: [{ move: "h2h3", verdict, score: { type: "cp", value: 0 }, highlight: null }],
    } as unknown as GameReview,
  }));
  const { atoms, container, click } = await render("analysis", {
    explanation: { ...explanation, verdict: deep },
  });
  await act(async () => atoms.set(tabReviewsAtom, { tab: "game" }));
  const mark = () => container.querySelector("[role=img]")?.getAttribute("aria-label");
  const title = () => container.querySelector("h2")?.textContent;
  await vi.waitFor(() => expect(mark()).toBe(`Coach.Grade.${before}`));
  expect(title()).toContain(`Coach.Grade.${before}`);

  explainMove.mockImplementation(async () => {
    // Así lo hace el comando: explicar la jugada corrige el análisis de la partida.
    verdict = deep;
    return {
      status: "ok",
      data: {
        id: 1,
        explanation: { ...explanation, verdict: deep },
        reasonFound: true,
        doubtful: false,
      },
    };
  });
  await click(ASK);
  await vi.waitFor(() => expect(title()).toBe(`Coach.Grade.${after}`));
  expect(mark()).toBe(`Coach.Grade.${after}`);
});

test("says why an opening move is played without asking the engine", async () => {
  const { tree, atoms, container } = await render("analysis");
  expect(container.textContent).not.toContain("Coach.Opening.Idea");

  await act(async () => {
    tree.getState().setFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    for (const payload of ["e4", "e5", "Nf3", "Nc6", "Bb5"]) tree.getState().makeMove({ payload });
  });
  expect(container.textContent).toContain("Coach.Opening.Idea");
  expect(atoms.get(boardPreviewAtom)?.shapes).toContainEqual({
    orig: "b5",
    dest: "c6",
    brush: "green",
  });
  expect(explainMove).not.toHaveBeenCalled();
});
