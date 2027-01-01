import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { useTrendGames } from "../useTrendGames";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { getGameReview, imported } = vi.hoisted(() => {
  const reviewed = (key: string, assisted = false) => ({
    key,
    review: { type: "reviewed", summary: { reviewedAt: "2027-01-01", assisted } },
  });
  return {
    getGameReview: vi.fn(async (key: string) => ({ status: "ok", data: { key } })),
    imported: [
      reviewed("a"),
      reviewed("helped", true),
      { key: "new", review: { type: "pending" } },
      reviewed("b"),
    ],
  };
});
vi.mock("@/bindings", () => ({ commands: { getGameReview } }));
vi.mock("../../games", () => ({
  useImportedGames: () => ({ games: imported, isLoading: false, reviewsError: undefined }),
}));
vi.mock("../trends", () => ({ trendGame: ({ key }: { key: string }) => key }));

test("reads the saved analyses, without the games played with help", async () => {
  let result: ReturnType<typeof useTrendGames> | undefined;
  function Probe() {
    result = useTrendGames();
    return null;
  }
  const root = createRoot(document.createElement("div"));
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () => root.render(<Probe />));
  await vi.waitFor(() => expect(result?.games).toEqual(["a", "b"]));
  expect(getGameReview).toHaveBeenCalledTimes(2);
});
