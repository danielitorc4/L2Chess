import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { expect, onTestFinished, test, vi } from "vitest";
import { LibraryPage } from "../LibraryPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { commands } = vi.hoisted(() => ({
  commands: { readings: vi.fn(), saveReading: vi.fn() },
}));
vi.mock("@/bindings", () => ({ commands }));
vi.mock("../../explain", () => ({ coachLanguage: () => "es" }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "es-ES" } }),
}));

async function mountPage() {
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
  // jsdom no lo tiene y Mantine lo llama al señalar una opción.
  Element.prototype.scrollIntoView = () => {};
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let mounted = true;
  const unmount = async () => {
    if (mounted) await act(async () => root.unmount());
    mounted = false;
    container.remove();
  };
  onTestFinished(unmount);
  await act(async () =>
    root.render(
      <MantineProvider env="test">
        <SWRConfig value={{ provider: () => new Map() }}>
          <LibraryPage />
        </SWRConfig>
      </MantineProvider>,
    ),
  );
  const row = (title: string) =>
    [...container.querySelectorAll("li button")].find((button) =>
      button.textContent!.includes(title),
    ) as HTMLButtonElement;
  return { container, unmount, row };
}

test("notes and status are saved together, even when leaving right away", async () => {
  commands.readings.mockResolvedValue({
    status: "ok",
    data: [{ book: "my-system", status: "reading", notes: "Capítulo 2" }],
  });
  commands.saveReading.mockResolvedValue({ status: "ok", data: null });
  const { container, unmount, row } = await mountPage();
  expect(row("Mi sistema").textContent).toContain("Coach.Library.Status.reading");

  await act(async () => row("Mi sistema").click());
  const read = container.querySelector<HTMLInputElement>('input[type="radio"][value="read"]')!;
  await act(async () => read.click());
  expect(row("Mi sistema").textContent).toContain("Coach.Library.Status.read");
  await unmount();
  expect(commands.saveReading.mock.calls).toEqual([
    [{ book: "my-system", status: "read", notes: "Capítulo 2" }],
  ]);
});

test("filters by topic", async () => {
  commands.readings.mockResolvedValue({ status: "ok", data: [] });
  const { container, row } = await mountPage();
  expect(row("Mi sistema")).toBeDefined();
  await act(async () => container.querySelector<HTMLInputElement>("input")!.click());
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent === "Coach.Library.Topic.rookEndgame",
  )!;
  await act(async () => option.click());
  expect(row("Mi sistema")).toBeUndefined();
  expect(row("Los 100 finales que hay que saber")).toBeDefined();
});

test("typing in a filter finds its options without accents", async () => {
  commands.readings.mockResolvedValue({ status: "ok", data: [] });
  const { container, row } = await mountPage();
  const author = [...container.querySelectorAll("label")].find(
    (label) => label.textContent === "Coach.Library.Filter.author",
  )!.control as HTMLInputElement;
  const type = (text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(author, text);
      author.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    });
  const options = () => [
    ...document
      .getElementById(author.getAttribute("aria-controls")!)!
      .querySelectorAll<HTMLElement>('[role="option"]'),
  ];
  await act(async () => author.focus());
  await act(async () => author.click());
  await type("muller");
  expect(options().map((option) => option.textContent)).toEqual(["Karsten Müller"]);
  await act(async () => options()[0].click());
  expect(row("Understanding Rook Endgames")).toBeDefined();
  expect(row("Mi sistema")).toBeUndefined();
  await type("zzz");
  expect(options()).toEqual([]);
  expect(document.body.textContent).toContain("Coach.Library.NoOption");
});

test("without coach.db the catalog works and notes are not editable", async () => {
  commands.readings.mockResolvedValue({ status: "error", error: "coach.db is not available" });
  const { container, row } = await mountPage();
  expect(container.textContent).toContain("coach.db is not available");
  await act(async () => row("Mi sistema").click());
  expect(container.querySelector("textarea")!.disabled).toBe(true);
});
