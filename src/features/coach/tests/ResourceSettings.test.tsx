import { MantineProvider } from "@mantine/core";
import { getDefaultStore } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test, vi } from "vitest";
import { ResourceNotes, ThreadsControl } from "../ResourceSettings";
import { threadsAtom } from "../resources";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/bindings", () => ({ commands: {}, events: {} }));
vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn(async () => {}) }));
vi.mock("@/state/atoms", async () => {
  const { atom } = await import("jotai");
  return {
    databaseConversionStateAtom: atom({}),
    enginesAtom: atom([]),
    sessionsAtom: atom([]),
  };
});
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
  }),
}));

test("choosing more threads is kept and shortens the estimate at once", async () => {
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
  vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(16);
  const store = getDefaultStore();
  store.set(threadsAtom, 4);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  await act(async () =>
    root.render(
      <MantineProvider>
        <ThreadsControl />
        <ResourceNotes />
      </MantineProvider>,
    ),
  );
  expect(container.textContent).toContain("13 min");
  const options = [...container.querySelectorAll<HTMLInputElement>("input[type=radio]")];
  expect(options.map(({ value }) => value)).toEqual(["1", "2", "4", "8", "16"]);
  await act(async () => options[3].click());
  expect(store.get(threadsAtom)).toBe(8);
  expect(container.textContent).toContain("7 min");
});
