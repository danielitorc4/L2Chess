import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { GameDetail } from "../GameDetail";
import type { ImportedGame } from "../games";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/bindings", () => ({
  commands: {
    getGameReview: async () => ({
      status: "ok",
      data: { player: "white", moves: [], mistakes: [] },
    }),
  },
}));
vi.mock("../games", () => ({
  useGameNotes: () => ({ texts: ["Apertura: Colle.", "Un error."], explanation: "9.h3 pierde." }),
}));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return {
    activeTabAtom: atom(null),
    currentTabAtom: atom(undefined),
    enginesAtom: atom([]),
    moveNotationTypeAtom: atom("letters"),
    tabsAtom: atom([]),
  };
});
vi.mock("@/utils/sound", () => ({ playSound: () => undefined }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "es-ES" }, t: (key: string) => key }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));

test("an analyzed game shows its notes before the moments", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const container = document.createElement("div");
  const imported = {
    key: "k",
    player: "white",
    game: { white: "Ana", black: "Luis", result: "0-1" },
    review: { type: "reviewed", summary: { reviewedAt: "2027-01-01" } },
  } as unknown as ImportedGame;
  const root = createRoot(container);
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <MantineProvider>
        <GameDetail imported={imported} />
      </MantineProvider>,
    ),
  );
  await vi.waitFor(() =>
    expect(container.textContent).toMatch(
      /Coach\.Notes\.Title.*Colle.*Un error.*9\.h3 pierde.*Coach\.Games\.MomentsTitle/,
    ),
  );
  await act(async () => root.unmount());
});
