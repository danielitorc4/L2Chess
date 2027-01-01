import { MantineProvider } from "@mantine/core";
import { parseUci } from "chessops";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import { positionFromFen } from "@/utils/chessops";
import { BoardEnding } from "../BoardEnding";
import { endingFromResult, endingOnBoard, noteTermination } from "../ending";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const http = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => http);
vi.mock("@/utils/http", () => ({ apiHeaders: (headers: object) => headers }));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeEach(() => {
  http.fetch.mockReset();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

const onBoard = (fen: string) => endingOnBoard(positionFromFen(fen)[0]!);

test("mate, stalemate and bare kings are read from the board", () => {
  expect(onBoard("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3")).toEqual({
    type: "checkmate",
    winner: "black",
  });
  expect(onBoard("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).toEqual({ type: "draw", reason: "stalemate" });
  expect(onBoard("7k/8/6K1/8/8/8/8/8 b - - 0 1")).toEqual({
    type: "draw",
    reason: "insufficientMaterial",
  });
  expect(onBoard("7k/8/6K1/8/8/8/8/R7 b - - 0 1")).toBeNull();
});

test.each([
  ["1-0", "Hikaru won by resignation", { type: "resignation", winner: "white" }],
  ["0-1", "Normal", { type: "resignation", winner: "black" }],
  ["0-1", "Hikaru won on time", { type: "timeout", winner: "black" }],
  ["1-0", "Time forfeit", { type: "timeout", winner: "white" }],
  ["1-0", "Hikaru won - game abandoned", { type: "win", winner: "white" }],
  ["1-0", undefined, { type: "win", winner: "white" }],
  ["1/2-1/2", "Game drawn by agreement", { type: "draw", reason: "agreement" }],
  ["1/2-1/2", "Game drawn by repetition", { type: "draw", reason: "threefoldRepetition" }],
  ["1/2-1/2", "Game drawn by 50-move rule", { type: "draw", reason: "fiftyMoveRule" }],
  [
    "1/2-1/2",
    "Game drawn by timeout vs insufficient material",
    { type: "draw", reason: "timeout" },
  ],
  ["1/2-1/2", "Normal", { type: "draw", reason: null }],
  ["*", "Normal", null],
] as const)("%s with “%s”", (result, termination, ending) => {
  expect(endingFromResult(result, termination)).toEqual(ending);
});

function game(moves: string[]) {
  const store = createTreeStore();
  for (const uci of moves) store.getState().appendMove({ payload: parseUci(uci)! });
  return store;
}

async function show(store: ReturnType<typeof createTreeStore>) {
  const board = document.createElement("div");
  const root = createRoot(board);
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <Provider store={createStore()}>
        <MantineProvider>
          <TreeStateContext.Provider value={store}>
            <BoardEnding orientation="white" />
          </TreeStateContext.Provider>
        </MantineProvider>
      </Provider>,
    ),
  );
  // `MantineProvider` añade sus estilos junto al tablero.
  return { board, label: () => board.querySelector("[role=status]")?.textContent ?? null };
}

test("a resignation against the engine shakes the king, only on the last move", async () => {
  const store = game(["e2e4", "e7e5"]);
  store.getState().goToEnd();
  const { board, label } = await show(store);
  expect(label()).toBeNull();

  await act(async () => {
    noteTermination(store.getState(), { type: "blackWins", reason: "resignation" });
    store.getState().setResult("0-1");
  });
  expect(label()).toBe("Coach.Ending.resignationCoach.Ending.black");
  expect(board.dataset).toMatchObject({ ending: "resignation", shaken: "white", animated: "" });
  expect(board.style.getPropertyValue("--white-king")).toBe("450% 750%");

  await act(async () => store.getState().goToPrevious());
  expect(label()).toBeNull();
  expect({ ...board.dataset }).toEqual({});
  expect(http.fetch).not.toHaveBeenCalled();
});

test("moves added while analysing do not move the end of the game", async () => {
  const store = game(["e2e4", "e7e5"]);
  store.getState().goToEnd();
  noteTermination(store.getState(), { type: "draw", reason: "agreement" });
  store.getState().setResult("1/2-1/2");
  const { label } = await show(store);
  expect(label()).toBe("Coach.Ending.drawCoach.Ending.draw.agreement");
  await act(async () => store.getState().makeMove({ payload: parseUci("g1f3")! }));
  expect(label()).toBeNull();
  await act(async () => store.getState().goToPrevious());
  expect(label()).not.toBeNull();
});

const imported = (site: string) => {
  const store = game(["e2e4", "e7e5"]);
  const { headers, setHeaders } = store.getState();
  setHeaders({
    ...headers,
    site,
    white: "Ana",
    black: "Luis",
    date: "2026.08.01",
    time: "15:27:49",
    result: "1-0",
  });
  return store;
};

test("the reason of an imported game is asked for when reaching its last move", async () => {
  const pgn = (time: string, how: string) =>
    `[Black "Luis"]\n[UTCDate "2026.08.01"]\n[UTCTime "${time}"]\n[Termination "${how}"]\n\n1. e4 e5 1-0`;
  const games = [
    { pgn: pgn("10:00:00", "Ana won on time") },
    { pgn: pgn("15:27:49", "Ana won by resignation") },
  ];
  http.fetch.mockResolvedValue({ ok: true, json: async () => ({ games }) });
  const store = imported("Chess.com");
  store.getState().goToStart();
  const { label } = await show(store);
  expect(http.fetch).not.toHaveBeenCalled();
  await act(async () => store.getState().goToEnd());
  expect(http.fetch.mock.calls[0][0]).toBe("https://api.chess.com/pub/player/ana/games/2026/08");
  await vi.waitFor(() => expect(label()).toBe("Coach.Ending.resignationCoach.Ending.white"));
});

test("without connection it only says who won", async () => {
  http.fetch.mockRejectedValue(new Error("offline"));
  const store = imported("https://lichess.org/L07dBpjM");
  store.getState().goToEnd();
  const { board, label } = await show(store);
  expect(http.fetch.mock.calls[0][0]).toBe("https://lichess.org/game/export/L07dBpjM?moves=false");
  await vi.waitFor(() => expect(label()).toBe("Coach.Ending.white"));
  expect(board.dataset.shaken).toBeUndefined();
});
