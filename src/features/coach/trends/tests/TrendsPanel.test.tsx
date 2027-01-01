import { MantineProvider } from "@mantine/core";
import { createInstance } from "i18next";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { expect, onTestFinished, test, vi } from "vitest";
import es from "@/translation/es-ES.json";
import { gameWeight, type Pace } from "../../games/pace";
import type { TrendGame } from "../trends";
import { TrendsPanel } from "../TrendsPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { state } = vi.hoisted(() => ({
  state: { games: undefined as unknown, error: undefined as Error | undefined },
}));
vi.mock("../useTrendGames", () => ({ useTrendGames: () => state }));
vi.mock("../../games/notes", () => ({}));
vi.mock("../../games/pgn", () => ({}));

/** Falla siempre una vez en el final. */
const played = (count: number, pace: Pace, control: string): TrendGame[] =>
  Array.from({ length: count }, () => ({
    pace,
    weight: gameWeight(control),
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
  const container = await mountPanel(played(19, "blitz", "300"));
  expect(container.textContent).toContain("Falta 1 partida analizada");
  expect(container.textContent).not.toContain("Por fase");
});

test("long games lead, and a single time control can be seen apart", async () => {
  const container = await mountPanel([...played(25, "bullet", "60"), ...played(5, "rapid", "600")]);
  const finding =
    "Final: fallas más. 10,0 errores importantes cada 100 jugadas, frente a 0,0 en el resto.";
  expect(container.textContent).toContain("una de 1 minuto vale 0,13; de 3, 0,36; de 5, 0,57");
  expect(container.textContent).toContain("de 30, 2, y una de 2 días por jugada, 4.");
  expect(container.textContent).toContain("20 partidas de 10 minutos y tienes 8");
  expect(container.textContent).toContain("peso medio 0,13");
  expect(container.textContent).toContain("Falta el equivalente a 12 partidas de 10 minutos");
  expect(container.textContent).not.toContain("Por fase");

  await act(async () =>
    [...container.querySelectorAll("label")]
      .find(({ textContent }) => textContent?.startsWith("Bullet"))!
      .click(),
  );
  expect(container.textContent).toContain(finding);
  expect(container.textContent).not.toContain("equivalente");
});

test("warns when enough weight comes mostly from short games", async () => {
  const mostly = await mountPanel([...played(8, "rapid", "600"), ...played(30, "blitz", "300")]);
  expect(mostly.textContent).toContain("Más de la mitad del peso");
  expect(mostly.textContent).toContain("Por fase");
  const slow = await mountPanel([...played(20, "rapid", "600"), ...played(30, "blitz", "300")]);
  expect(slow.textContent).not.toContain("Más de la mitad del peso");
});

test("says why the analyses cannot be read", async () => {
  const container = await mountPanel(undefined, new Error("newer version (3)"));
  expect(container.textContent).toContain("newer version (3)");
});
