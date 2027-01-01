import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { GamesPage } from "../GamesPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { status, navigate } = vi.hoisted(() => ({
  navigate: vi.fn(),
  status: { importing: false, reviewsError: undefined as Error | undefined },
}));
vi.mock("../games", () => ({
  useImportedGames: () => ({ games: [], isLoading: false, reviewsError: status.reviewsError }),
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
vi.mock("@tanstack/react-router", () => ({ Link: () => null, useNavigate: () => navigate }));

async function mountPage() {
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

  await render();
  return container;
}

test("a long first import says what is happening instead of asking for an account", async () => {
  status.importing = true;
  onTestFinished(() => void (status.importing = false));
  const container = await mountPage();
  expect(container.textContent).toContain("Coach.Games.Importing");
  expect(container.textContent).not.toContain("Coach.Games.Empty.Title");
});

test("says why the saved reviews cannot be read", async () => {
  status.reviewsError = new Error("coach.db was created by a newer version (3)");
  onTestFinished(() => void (status.reviewsError = undefined));
  const container = await mountPage();
  expect(container.textContent).toContain("Coach.Games.ReviewsUnavailable");
  expect(container.textContent).toContain("newer version (3)");
});

test("the gear opens the resource settings", async () => {
  const container = await mountPage();
  const gear = container.querySelector<HTMLButtonElement>('[aria-label="Coach.Resources"]');
  await act(async () => gear?.click());
  expect(navigate).toHaveBeenCalledWith({ to: "/settings", search: { tab: "resources" } });
});
