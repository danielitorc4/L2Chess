import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import type { Attempt, Exercise, OpeningExercise, StudyQueue } from "../../contract";
import { MistakesPage } from "../MistakesPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Board = {
  fen: string;
  movable: { color?: string; events: { after: (from: string, to: string) => void } };
};
const { board, studyQueue, answerExercise, checkExerciseMove } = vi.hoisted(() => ({
  board: { props: null as unknown },
  studyQueue: vi.fn(),
  answerExercise: vi.fn(),
  checkExerciseMove: vi.fn(),
}));
vi.mock("@/bindings", () => ({
  commands: { studyQueue, answerExercise, checkExerciseMove },
  events: {},
}));
vi.mock("@/chessground/Chessground", () => ({
  Chessground: (props: unknown) => {
    board.props = props;
    return null;
  },
}));
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "es-ES" },
    t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
  }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null, useNavigate: () => vi.fn() }));
vi.mock("../../trends/TrendsPanel", () => ({
  TrendsPanel: ({ onPractise }: { onPractise: (exercises: Exercise[]) => void }) => (
    <button onClick={() => onPractise([exercise("pattern")])}>pattern</button>
  ),
}));
vi.mock("../../games", () => ({
  gameWeight: (control?: string) => (control ? 0.1 : 0.5),
  useImportedGames: () => ({
    games: [{ key: "game", game: { time_control: "60" } }],
    isLoading: false,
  }),
  useImportStatus: () => ({ waiting: 0 }),
}));
vi.mock("../../explain", async (original) => ({
  ...(await original<object>()),
  engineAtom: (await import("jotai")).atom({ path: "/sf", threads: 4, memoryMb: 256 }),
}));

const verdict = { grade: "blunder", winChanceBest: 60, winChancePlayed: 20 } as const;
const line = (move: string) => ({
  moves: [move],
  score: { type: "cp", value: 0 } as const,
  depth: 20,
});

/** 1.g4 fue el fallo y 1.e4, lo mejor. */
function exercise(key: string): Exercise {
  return {
    key,
    gameKey: "game",
    ply: 0,
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    move: "g2g4",
    verdict,
    phase: "opening",
    lines: [line("g2g4"), line("e2e4"), line("d2d4")],
    times: 1,
    card: null,
  };
}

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
  studyQueue.mockReset();
  answerExercise.mockReset().mockResolvedValue({ status: "ok", data: null });
  checkExerciseMove.mockReset().mockImplementation(async (_engine, _fen, move) => ({
    status: "ok",
    data: { accepted: move !== "a2a3", verdict } satisfies Attempt,
  }));
});

async function open(queue: Partial<StudyQueue>) {
  studyQueue.mockResolvedValue({
    status: "ok",
    data: { exercises: [], openings: [], waiting: 0, nextDue: null, ...queue },
  });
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
          <MistakesPage />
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
  const play = (from: string, to: string) =>
    act(async () => (board.props as Board).movable.events.after(from, to));
  return { container, click, play };
}

test("only the first answer counts, and the solution waits until the end", async () => {
  const { container, click, play } = await open({ exercises: [exercise("a")] });
  await click("Coach.Practice.Start");
  expect(container.textContent).not.toContain("1.e4");
  expect(container.textContent).toContain("Coach.Unsolved");

  await play("a2", "a3");
  expect(container.textContent).toContain("Coach.Practice.Wrong");
  // La pieza vuelve a su sitio para probar otra.
  expect((board.props as Board).fen).toContain("PPPPPPPP/RNBQKBNR w");
  await play("d2", "d4");
  expect(container.textContent).toContain("Coach.Practice.Right ");
  expect(container.textContent).toContain("1.e4");
  expect((board.props as Board).movable.color).toBeUndefined();

  expect(answerExercise).toHaveBeenCalledTimes(1);
  expect(answerExercise.mock.calls[0][0]).toMatchObject({ key: "a", correct: false });
});

test("asking for the solution counts as a failure", async () => {
  const { container, click } = await open({ exercises: [exercise("a")] });
  await click("Coach.Practice.Start");
  await click("Coach.Practice.Solution");
  expect(answerExercise.mock.calls[0][0]).toMatchObject({ key: "a", correct: false });
  expect(container.textContent).toContain("Coach.Practice.ComesBack");
});

test("a solved exercise stays until the next one is asked for", async () => {
  const { container, click, play } = await open({ exercises: [exercise("a"), exercise("b")] });
  await click("Coach.Practice.Start");
  await play("e2", "e4");
  expect(answerExercise.mock.calls[0][0]).toMatchObject({ key: "a", correct: true });
  expect(container.textContent).toContain('"number":1');
  await click("Coach.Puzzles.Next");
  expect(container.textContent).toContain('"number":2');
  await play("e2", "e4");
  expect(answerExercise).toHaveBeenCalledTimes(2);

  await click("Coach.Practice.Finish");
  expect(studyQueue).toHaveBeenCalledTimes(2);
});

test("an engine failure is not counted", async () => {
  const { container, click, play } = await open({ exercises: [exercise("a")] });
  checkExerciseMove.mockResolvedValue({ status: "error", error: "Engine error" });
  await click("Coach.Practice.Start");
  await play("a2", "a3");
  expect(container.textContent).toContain("Engine error");
  expect(answerExercise).not.toHaveBeenCalled();
});

test("the queue knows how much each game weighs", async () => {
  await open({});
  expect(studyQueue.mock.calls[0][1]).toEqual({ games: { game: 0.1 }, other: 0.5, players: [] });
});

const sicilian: OpeningExercise = {
  key: "sicilian|Nf3",
  san: "Nf3",
  line: ["e4", "c5"],
  card: null,
};

test("an answer of the repertoire has to be the chosen one", async () => {
  const { container, click, play } = await open({ openings: [sicilian] });
  expect(container.textContent).toContain('Coach.Practice.Today {"count":1}');
  await click("Coach.Practice.Start");
  expect(container.textContent).toContain("1.e4 c5");
  expect(container.textContent).not.toContain("2.♘f3");

  await play("b1", "c3");
  expect(container.textContent).toContain('Coach.Practice.OpeningWrong {"move":"2.♘c3"}');
  await play("g1", "f3");
  expect(container.textContent).toContain('Coach.Practice.OpeningRight {"move":"2.♘f3"}');
  // No hace falta el motor, y solo cuenta la primera respuesta.
  expect(checkExerciseMove).not.toHaveBeenCalled();
  expect(answerExercise).toHaveBeenCalledTimes(1);
  expect(answerExercise.mock.calls[0][0]).toMatchObject({
    kind: "opening",
    key: "sicilian|Nf3",
    correct: false,
  });
});

test("mistakes go before the repertoire", async () => {
  const { click, play } = await open({ exercises: [exercise("a")], openings: [sicilian] });
  await click("Coach.Practice.Start");
  await play("e2", "e4");
  expect(answerExercise.mock.calls[0][0]).toMatchObject({ kind: "mistake", key: "a" });
  await click("Coach.Puzzles.Next");
  await play("g1", "f3");
  expect(answerExercise.mock.calls[1][0]).toMatchObject({ kind: "opening", correct: true });
});

test("says when the next review is", async () => {
  const { container } = await open({ nextDue: "2027-01-02", waiting: 3 });
  expect(container.textContent).toContain("sábado, 2 de enero");
  expect(container.textContent).toContain("Coach.Practice.Waiting");
});

test("practising a pattern does not move the scheduled reviews", async () => {
  const { container, click, play } = await open({});
  await click("pattern");
  await play("e2", "e4");
  expect(container.textContent).toContain("Coach.Practice.RightBest");
  expect(container.textContent).not.toContain("Coach.Practice.ComesBack");
  expect(answerExercise).not.toHaveBeenCalled();
});
