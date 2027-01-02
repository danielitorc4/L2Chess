import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import FenSearch from "@/components/panels/info/FenSearch";
import { createTreeStore } from "@/state/store/tree";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PHILIDOR = "rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1";

vi.mock("@/bindings", () => ({
  commands: {
    listOpenings: async () => [
      { name: "Philidor Defense", fen: PHILIDOR },
      { name: "Ruy Lopez", fen: "8/8/8/8/8/8/8/8 w - - 0 1" },
    ],
  },
  events: {},
}));
vi.mock("@/components/common/ImportImageButton", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "es-ES" }, t: (key: string) => key }),
}));

test("an opening is found by its Spanish name and puts its position on the board", async () => {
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
  const store = createTreeStore();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <MantineProvider env="test">
        <TreeStateContext value={store}>
          <FenSearch />
        </TreeStateContext>
      </MantineProvider>,
    ),
  );

  const input = container.querySelector("input")!;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setValue.call(input, "defensa phil");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  expect(options[0].textContent).toContain("Defensa Philidor");
  expect(options.some(({ textContent }) => textContent?.includes("Española"))).toBe(false);

  await act(async () => options[0].click());
  expect(store.getState().headers.fen).toBe(PHILIDOR);
  await act(async () => root.unmount());
});
