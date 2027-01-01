import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import PuzzleBoard from "@/components/puzzles/PuzzleBoard";
import { createTreeStore } from "@/state/store/tree";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Board = { movable: { events: { after: (from: string, to: string) => void } } };
const board = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("@/chessground/Chessground", () => ({
  Chessground: (props: unknown) => {
    board.props = props;
    return null;
  },
}));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));

test("solving a puzzle stays on it until the next one is asked for", async () => {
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
  const puzzle = {
    id: 1,
    fen: "6k1/1p3ppp/8/8/8/8/5PPP/R5K1 b - - 0 1",
    moves: ["b7b6", "a1a8"],
    rating: 1000,
    rating_deviation: 1,
    popularity: 1,
    nb_plays: 1,
    completion: "incomplete" as const,
  };
  const store = createTreeStore();
  store.getState().setFen(puzzle.fen);
  store.getState().makeMove({ payload: { from: 49, to: 41 } });
  const changeCompletion = vi.fn(async () => undefined);
  const generatePuzzle = vi.fn(async () => undefined);

  const root = createRoot(document.createElement("div"));
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={store}>
          <PuzzleBoard
            puzzles={[puzzle]}
            currentPuzzle={0}
            changeCompletion={changeCompletion}
            generatePuzzle={generatePuzzle}
            db="/puzzles.duckdb"
          />
        </TreeStateContext.Provider>
      </MantineProvider>,
    ),
  );
  await act(async () => (board.props as Board).movable.events.after("a1", "a8"));

  expect(changeCompletion).toHaveBeenCalledWith("correct");
  expect(generatePuzzle).not.toHaveBeenCalled();
  expect(store.getState().currentNode().san).toBe("Ra8#");
});
