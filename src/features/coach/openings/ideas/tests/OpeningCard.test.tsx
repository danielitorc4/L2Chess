import { MantineProvider } from "@mantine/core";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { boardPreviewAtom } from "../../../preview";
import { replay } from "../card";
import { OpeningCard } from "../OpeningCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/bindings", () => ({ commands: {}, events: {} }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "es-ES" },
    t: (key: string, values?: { square?: string }) =>
      values?.square ? `${key.split(".").pop()} de ${values.square}` : key,
  }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return { moveNotationTypeAtom: atom("letters"), enginesAtom: atom([]) };
});

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});

async function render(line: string) {
  const fens = replay(line).map(({ fenAfter }) => fenAfter);
  const atoms = createStore();
  const container = document.createElement("div");
  const root = createRoot(container);
  const unmount = () => act(async () => root.unmount());
  onTestFinished(unmount);
  await act(async () =>
    root.render(
      <MantineProvider>
        <Provider store={atoms}>
          <OpeningCard fens={fens} />
        </Provider>
      </MantineProvider>,
    ),
  );
  const click = (text: string) =>
    act(async () =>
      [...container.querySelectorAll("button")].find((b) => b.textContent === text)!.click(),
    );
  return { atoms, container, click, unmount, fen: fens[fens.length - 1] };
}

test("shows the card, and its lines on the board", async () => {
  const { atoms, container, click, unmount, fen } = await render("e4 e5 Nf3 Nc6 Bb5");
  // Las marcas de piezas y jugadas se escriben en castellano.
  const text = container.querySelector("article")!.textContent;
  expect(text).toContain("defensor del P de e5");
  expect(text).not.toMatch(/[[\]{}]/);

  await click("11.Cbd2");
  const preview = atoms.get(boardPreviewAtom)!;
  expect(preview.nodeFen).toBe(fen);
  expect(preview.position?.lastMove).toEqual(["b1", "d2"]);
  await click("Coach.Preview.Back");
  expect(atoms.get(boardPreviewAtom)).toBeNull();

  await click("Coach.Opening.ShowStructure");
  expect(atoms.get(boardPreviewAtom)?.position?.fen).toMatch(/^8\/[p\d]+\/[p\d]+\//);
  await unmount();
  expect(atoms.get(boardPreviewAtom)).toBeNull();
});

test("shows nothing away from the known openings", async () => {
  const { container } = await render("a4");
  expect(container.querySelector("article")).toBeNull();
});

test("a variation links to the card of its family", async () => {
  const { container, click } = await render("e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6");
  // Solo lo que cambia: la estructura está en la ficha de la Siciliana.
  expect(container.textContent).not.toContain("Coach.Opening.Structure");
  await click("Coach.Opening.OtherCard");
  expect(container.textContent).toContain("Coach.Opening.Structure");
  await click("Coach.Opening.OtherCard");
  expect(container.textContent).not.toContain("Coach.Opening.Structure");
});
