import { MantineProvider } from "@mantine/core";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import type { BestMovesPayload } from "@/bindings";
import Board from "@/components/boards/Board";
import EvalListener from "@/components/boards/EvalListener";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  activeTabAtom,
  currentThreatAtom,
  enginesAtom,
  tabEngineSettingsFamily,
  tabsAtom,
} from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import { swapMove } from "@/utils/chessops";
import type { Engine } from "@/utils/engines";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  listeners: new Set<(event: { payload: unknown }) => void>(),
  getBestMoves: vi.fn(async () => ({ status: "ok", data: null })),
  board: null as unknown as { drawable: { autoShapes: { orig: string; brush: string }[] } },
}));
vi.mock("@/bindings", async (original) => ({
  ...(await original<object>()),
  events: {
    bestMovesPayload: {
      listen: async (listener: (event: { payload: unknown }) => void) => {
        mocks.listeners.add(listener);
        return () => mocks.listeners.delete(listener);
      },
    },
  },
  commands: {
    getBestMoves: mocks.getBestMoves,
    stopEngine: async () => ({ status: "ok", data: null }),
  },
}));
vi.mock("@/utils/directories", () => ({ getEnginesDir: async () => "/engines" }));
vi.mock("@tauri-apps/api/path", () => ({ resolve: async (...parts: string[]) => parts.join("/") }));
vi.mock("@tauri-apps/plugin-fs", async (original) => ({
  ...(await original<object>()),
  exists: async () => true,
  writeTextFile: async () => undefined,
  readTextFile: async () => JSON.stringify([engine]),
}));
vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => "windows" }));
vi.mock("@/chessground/Chessground", () => ({
  Chessground: (props: typeof mocks.board) => {
    mocks.board = props;
    return null;
  },
}));

// La posición de la captura de Daniel: tras 9.b4 mueven las negras.
const FEN = "r1bqk2r/1pp2p2/p1np1n1p/2b1p1p1/PPB1P3/2PP1N2/3N1PPP/R1BQ1RK1 b kq - 0 9";
const MULTI_PV = [
  { name: "MultiPV", value: 3 },
  { name: "Hash", value: 1024 },
  { name: "Threads", value: 4 },
];
const engine = {
  type: "local",
  id: "sf",
  name: "Stockfish",
  path: "/sf",
  version: "19",
  loaded: true,
  settings: MULTI_PV,
  go: { t: "Infinite" },
} as unknown as Engine;

const emit = (engineId: string, fen: string, moves: [string, number][], played: string[] = []) =>
  act(async () => {
    const payload = {
      engine: engineId,
      tab: "tab",
      fen,
      moves: played,
      progress: 50,
      bestLines: moves.map(([uci, value], i) => ({
        score: { value: { type: "cp", value }, wdl: null },
        uciMoves: [uci],
        sanMoves: [uci],
        multipv: i + 1,
        depth: 20,
        nodes: 1,
        nps: 1,
      })),
    } as unknown as BestMovesPayload;
    for (const listener of mocks.listeners) listener({ payload });
  });

beforeEach(() => {
  mocks.listeners.clear();
  mocks.getBestMoves.mockClear();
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
});

async function open(threat: boolean) {
  const atoms = createStore();
  atoms.set(tabsAtom, [
    { name: "", value: "tab", type: "analysis", gameOrigin: { kind: "none" } },
  ] as never);
  atoms.set(activeTabAtom, "tab");
  // Los motores se leen de un archivo: se espera a que la app los tenga.
  atoms.sub(enginesAtom, () => undefined);
  await vi.waitFor(() => expect(atoms.get(enginesAtom)).toHaveLength(1));
  atoms.set(currentThreatAtom, threat);
  const settings = tabEngineSettingsFamily({ engineId: "sf", tab: "tab" });
  atoms.set(settings, {
    enabled: true,
    settings: MULTI_PV,
    go: { t: "Infinite" },
    synced: true,
  } as never);

  const tree = createTreeStore();
  tree.getState().setFen(FEN);
  const root = createRoot(document.createElement("div"));
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <Provider store={atoms}>
        <MantineProvider>
          <TreeStateContext.Provider value={tree}>
            <EvalListener />
            <Board editingMode={false} boardRef={{ current: null }} />
          </TreeStateContext.Provider>
        </MantineProvider>
      </Provider>,
    ),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 80)));
  return {
    atoms,
    tree,
    score: () => tree.getState().currentNode().score?.value.value,
    arrows: () => mocks.board.drawable.autoShapes.map(({ orig, brush }) => [orig, brush]),
  };
}

test("a threat never becomes the score of the position", async () => {
  const { score, arrows, tree } = await open(true);

  await emit("sf", swapMove(FEN), [["b4c5", 736]]);
  expect(score()).toBeUndefined();
  expect(arrows()).toEqual([["b4", "threat"]]);

  await emit("sf-position", FEN, [["c5a7", 88]]);
  expect(score()).toBe(88);
  await emit("sf", swapMove(FEN), [["b4c5", 740]]);
  expect(score()).toBe(88);

  // Al avanzar, un resultado de la posición anterior ya no cuenta.
  await act(async () => tree.getState().makeMove({ payload: "Ba7" }));
  await emit("sf-position", FEN, [["c5a7", 88]]);
  expect(score()).toBeUndefined();
  await emit("sf-position", FEN, [["b4b5", 91]], ["c5a7"]);
  expect(score()).toBe(91);
});

test("the position is searched apart, briefly and with little memory", async () => {
  await open(true);
  const extraOptions = [{ name: "Threads", value: "4" }];
  expect(mocks.getBestMoves).toHaveBeenCalledWith(
    "sf-position",
    "/sf",
    "tab",
    { t: "Time", c: 2000 },
    { fen: FEN, moves: [], extraOptions },
  );
});

test("without threats there is one search, and it gives score and arrows", async () => {
  const { atoms, score, arrows } = await open(false);
  expect(mocks.getBestMoves).toHaveBeenCalledTimes(1);
  await emit("sf", FEN, [["c5a7", 88]]);
  expect(score()).toBe(88);
  expect(arrows()).toEqual([["c5", "blue"]]);

  // Las flechas del otro modo no se quedan en el tablero.
  await act(async () => atoms.set(currentThreatAtom, true));
  expect(arrows()).toEqual([]);
});
