import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { createTreeStore } from "@/state/store/tree";
import { getPGN } from "@/utils/chess";
import type { Engine } from "@/utils/engines";
import { coachLanguage, findStockfish, isAssisted, markAssisted, useExplain } from "./explain";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { explainMove, flagExplanation, engines } = vi.hoisted(() => ({
  explainMove: vi.fn(),
  flagExplanation: vi.fn(),
  engines: { current: [] as unknown[] },
}));
vi.mock("@/bindings", () => ({ commands: { explainMove, flagExplanation } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "es-ES" } }) }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return { enginesAtom: atom(() => engines.current), sessionsAtom: atom([]) };
});

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

function local(name: string, version: string): Engine {
  return { type: "local", id: name + version, name, version, path: `/${name}-${version}` };
}

test("picks the newest local Stockfish", () => {
  const remote = { type: "lichess", id: "r", name: "Stockfish cloud", url: "" } as Engine;
  const installed = [local("Lc0", "30"), local("Stockfish", "9"), remote, local("Stockfish", "19")];
  expect(findStockfish(installed)?.path).toBe("/Stockfish-19");
  expect(findStockfish([remote, local("Lc0", "30")])).toBeUndefined();
});

test("explains in Spanish only when the app is in Spanish", () => {
  expect(["es-ES", "en-US", "fr-FR"].map(coachLanguage)).toEqual(["es", "en", "en"]);
});

type Hook = ReturnType<typeof useExplain>;

function render(move: string) {
  const seen = { current: null as unknown as Hook };
  function Probe({ move }: { move: string }) {
    seen.current = useExplain("tab", START, move);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  onTestFinished(() => act(async () => root.unmount()));
  const store = createStore();
  const show = (next: string) =>
    act(async () =>
      root.render(
        <Provider store={store}>
          <Probe move={next} />
        </Provider>,
      ),
    );
  return { seen, show, first: show(move) };
}

beforeEach(() => {
  explainMove.mockReset();
  engines.current = [local("Stockfish", "19")];
});

test("asks only on demand and drops the answer when the move changes", async () => {
  explainMove.mockImplementation(async (_engine, request) => ({
    status: "ok",
    data: request.move,
  }));
  const { seen, show, first } = render("e2e4");
  await first;
  expect(explainMove).not.toHaveBeenCalled();

  await act(async () => seen.current.explain());
  expect(explainMove).toHaveBeenCalledWith(expect.objectContaining({ path: "/Stockfish-19" }), {
    fen: START,
    move: "e2e4",
    level: "intermediate",
    language: "es",
  });
  expect(seen.current.result).toBe("e2e4");

  await show("d2d4");
  expect(seen.current.result).toBeUndefined();
  expect(explainMove).toHaveBeenCalledTimes(1);
});

test("reports a failure and tries again", async () => {
  explainMove.mockResolvedValueOnce({ status: "error", error: "Engine error" });
  explainMove.mockResolvedValueOnce({ status: "ok", data: "done" });
  const { seen, first } = render("g1f3");
  await first;
  await act(async () => seen.current.explain());
  expect(seen.current.error?.message).toBe("Engine error");
  await act(async () => seen.current.explain());
  expect(seen.current.result).toBe("done");
  expect(seen.current.error).toBeUndefined();
});

test("flags a doubtful text without asking for it again", async () => {
  explainMove.mockResolvedValue({ status: "ok", data: { id: 7, doubtful: false } });
  flagExplanation.mockResolvedValue({ status: "ok", data: null });
  const { seen, first } = render("c2c4");
  await first;
  await act(async () => seen.current.explain());
  await act(async () => seen.current.setDoubtful(true));
  expect(flagExplanation).toHaveBeenCalledWith(7, true);
  expect(seen.current.result?.doubtful).toBe(true);
  expect(explainMove).toHaveBeenCalledTimes(1);
});

test("says when there is no engine", async () => {
  engines.current = [];
  const { seen, first } = render("b1c3");
  await first;
  await act(async () => seen.current.explain());
  expect(seen.current.hasEngine).toBe(false);
  expect(explainMove).not.toHaveBeenCalled();
});

test("marks the game as assisted and keeps the tag in the PGN", () => {
  const store = createTreeStore();
  expect(isAssisted(store.getState().headers)).toBe(false);
  markAssisted(store.getState());
  const { headers, root } = store.getState();
  expect(isAssisted(headers)).toBe(true);
  const pgn = getPGN(root, {
    headers,
    comments: true,
    extraMarkups: true,
    glyphs: true,
    variations: true,
  });
  expect(pgn).toContain('[Assisted "1"]');
});
