import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import TopBar from "@/components/TopBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  getCurrentWebviewWindow: () => ({
    isMaximized: async () => false,
    onResized: async () => () => undefined,
  }),
}));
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

/** Textos que llevan el punto azul, con el menú Ayuda abierto. */
async function marked(dot: boolean) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
  });
  const menus = [
    { label: "File", options: [{ label: "Exit" }] },
    { label: "Help", dot, options: [{ label: "Check for updates", dot }, { label: "About" }] },
  ];
  await act(async () =>
    root.render(
      <MantineProvider>
        <TopBar menuActions={menus} />
      </MantineProvider>,
    ),
  );
  const help = [...container.querySelectorAll("button")].find((b) => b.textContent === "Help")!;
  await act(async () => help.click());
  expect(document.body.textContent).toContain("Check for updates");
  return [...document.querySelectorAll(".mantine-Indicator-indicator")].map(
    (mark) => mark.parentElement!.textContent,
  );
}

test("a new version marks the menu and its option, and nothing else", async () => {
  expect(await marked(true)).toEqual(["Help", "Check for updates"]);
});

test("without a new version no menu is marked", async () => {
  expect(await marked(false)).toEqual([]);
});
