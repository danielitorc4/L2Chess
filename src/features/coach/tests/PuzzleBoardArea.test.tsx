import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { PuzzleBoardArea } from "../PuzzleBoardArea";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/state/atoms", async () => ({
  jumpToNextPuzzleAtom: (await import("jotai")).atom(false),
}));

test("the buttons below the board move between puzzles", async () => {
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
  const onNext = vi.fn();
  const host = document.createElement("div");
  await act(async () =>
    createRoot(host).render(
      <MantineProvider>
        <PuzzleBoardArea onNext={onNext}>tablero</PuzzleBoardArea>
      </MantineProvider>,
    ),
  );
  const [previous, next] = host.querySelectorAll("button");
  expect(previous.disabled).toBe(true);
  await act(async () => next.click());
  expect(onNext).toHaveBeenCalledOnce();
});
