import { act } from "react";
import { createRoot } from "react-dom/client";
import { getDefaultStore } from "jotai";
import { mutate } from "swr";
import { expect, onTestFinished, test, vi } from "vitest";
import { useImportedGames, useReviewable, useReviewEstimate } from "..";
import { threadsAtom } from "../../resources";
import { REVIEWS_KEY, reviewSpeedAtom } from "../queue";

const mocks = vi.hoisted(() => ({ reviewed: [] as { key: string; outdated?: boolean }[] }));

vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn(async () => {}) }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return {
    databaseConversionStateAtom: atom({}),
    enginesAtom: atom([]),
    sessionsAtom: atom([]),
  };
});
vi.mock("../library", () => ({
  storedGames: async () => [
    { key: "a", player: "white", game: { ply_count: 60 } },
    { key: "ajena", player: null, game: { ply_count: 500 } },
    { key: "b", player: "black", game: { ply_count: 40 } },
    { key: "c", player: "black", game: { ply_count: 80 } },
  ],
}));
vi.mock("@/bindings", () => ({
  commands: { reviewedGames: async () => ({ status: "ok", data: [...mocks.reviewed] }) },
}));

test("the list and the estimate follow each finished review", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let states: string[] = [];
  let offered: string[] = [];
  let estimate: unknown;
  function Probe() {
    states = useImportedGames().games.map(({ review }) => review.type);
    const games = useReviewable("recent");
    offered = games.map(({ key }) => key);
    estimate = useReviewEstimate(games);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () => root.render(<Probe />));
  await vi.waitFor(() => expect(states).toEqual(Array(4).fill("pending")));
  expect(offered).toEqual(["a", "b", "c"]);
  expect(estimate).toEqual({ seconds: 180, measured: false });

  // Antes la lista se quedaba con los análisis que había al abrir la página.
  mocks.reviewed = [{ key: "a" }];
  await act(async () => {
    getDefaultStore().set(reviewSpeedAtom, 0.5);
    await mutate(REVIEWS_KEY);
  });
  expect(states).toEqual(["reviewed", "pending", "pending", "pending"]);
  expect(offered).toEqual(["b", "c"]);
  expect(estimate).toEqual({ seconds: 60, measured: true });
  // Con el doble de hilos, la mitad de tiempo.
  await act(async () => getDefaultStore().set(threadsAtom, 8));
  expect(estimate).toMatchObject({ seconds: 30 });
  mocks.reviewed = [{ key: "a" }, { key: "b" }];
  await act(async () => mutate(REVIEWS_KEY));
  expect(states[2]).toBe("reviewed");

  // Mientras se repite un análisis, el anterior sigue a la vista.
  mocks.reviewed = [{ key: "a", outdated: true }, { key: "b" }];
  await act(async () => mutate(REVIEWS_KEY));
  expect(states[0]).toBe("reviewed");
  expect(offered).toEqual(["c"]);
  await act(async () => root.unmount());
});
