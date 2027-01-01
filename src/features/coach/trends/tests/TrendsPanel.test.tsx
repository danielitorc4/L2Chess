import { MantineProvider } from "@mantine/core";
import { createInstance } from "i18next";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { expect, onTestFinished, test, vi } from "vitest";
import es from "@/translation/es-ES.json";
import type { Pace, TrendGame } from "../trends";
import { TrendsPanel } from "../TrendsPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { state } = vi.hoisted(() => ({
  state: { games: undefined as unknown, error: undefined as Error | undefined },
}));
vi.mock("../useTrendGames", () => ({ useTrendGames: () => state }));
vi.mock("../../games/notes", () => ({}));
vi.mock("../../games/pgn", () => ({}));

/** Falla siempre una vez en el final. */
const played = (count: number, pace: Pace): TrendGame[] =>
  Array.from({ length: count }, () => ({
    pace,
    opening: null,
    side: "white",
    moves: [
      ...Array(20).fill({ phase: "opening", clock: null, error: null }),
      ...Array(9).fill({ phase: "endgame", clock: null, error: null }),
      { phase: "endgame", clock: null, error: "positional" },
    ],
  }));

async function mountPanel(games: TrendGame[] | undefined, error?: Error) {
  Object.assign(state, { games, error });
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const i18n = createInstance().use(initReactI18next);
  await i18n.init({
    lng: "es-ES",
    resources: { "es-ES": es },
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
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
        <I18nextProvider i18n={i18n}>
          <TrendsPanel />
        </I18nextProvider>
      </MantineProvider>,
    ),
  );
  return container;
}

test("says how many games are missing instead of showing noise", async () => {
  const container = await mountPanel(played(19, "blitz"));
  expect(container.textContent).toContain("Falta 1 partida analizada");
  expect(container.textContent).not.toContain("Por fase");
});

test("starts with the most played time control and warns when they are mixed", async () => {
  const container = await mountPanel([...played(25, "bullet"), ...played(5, "rapid")]);
  expect(container.textContent).toContain(
    "Final: fallas más. 10,0 errores importantes cada 100 jugadas, frente a 0,0 en el resto.",
  );
  expect(container.textContent).not.toContain("se mezclan");

  const choose = (label: string) =>
    act(async () =>
      [...container.querySelectorAll("label")]
        .find(({ textContent }) => textContent?.startsWith(label))!
        .click(),
    );
  await choose("Todos los ritmos");
  expect(container.textContent).toContain("se mezclan ritmos distintos: Bullet (25) y Rápidas (5)");
  await choose("Rápidas");
  expect(container.textContent).toContain("Faltan 15 partidas");
  expect(container.textContent).not.toContain("Por fase");
});

test("says why the analyses cannot be read", async () => {
  const container = await mountPanel(undefined, new Error("newer version (3)"));
  expect(container.textContent).toContain("newer version (3)");
});
