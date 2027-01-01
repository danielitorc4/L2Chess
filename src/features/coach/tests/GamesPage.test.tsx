import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { GamesPage } from "../GamesPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { status } = vi.hoisted(() => ({ status: { importing: false } }));
vi.mock("../games", () => ({
  useImportedGames: () => ({ games: [], isLoading: false }),
  useImportStatus: () => ({ ...status, paused: false, engineMissing: false, waiting: 0 }),
}));
vi.mock("../GameDetail", () => ({ GameDetail: () => null }));
vi.mock("../explain", () => ({ findStockfish: () => undefined }));
vi.mock("@/utils/tabs", () => ({ createTab: vi.fn() }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return {
    activeTabAtom: atom(null),
    enginesAtom: atom([]),
    gamePlayer1SettingsAtom: atom({ type: "human" }),
    gamePlayer2SettingsAtom: atom({ type: "human" }),
    sessionsAtom: atom([{}]),
    tabsAtom: atom([]),
  };
});
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@tanstack/react-router", () => ({ Link: () => null, useNavigate: () => vi.fn() }));

test("a long first import says what is happening instead of asking for an account", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(() => act(async () => root.unmount()));
  const render = () =>
    act(async () =>
      root.render(
        <MantineProvider>
          <GamesPage />
        </MantineProvider>,
      ),
    );

  status.importing = true;
  await render();
  expect(container.textContent).toContain("Coach.Games.Importing");
  expect(container.textContent).not.toContain("Coach.Games.Empty.Title");

  act(() => root.unmount());
});
