import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { ReportText } from "../ReportButton";
import { type ReportSubject, sendPending } from "../reports";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "1.0.40" }));
vi.mock("@tauri-apps/plugin-log", () => ({ error: async () => undefined }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const subject: ReportSubject = {
  kind: "idea",
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  move: "e2e4",
  language: "es",
  text: "Ocupa el centro.",
  level: null,
  grade: null,
  lines: null,
};

const service = vi.fn();
const sent = () => service.mock.calls.map(([, { body }]) => JSON.parse(body));

beforeEach(() => {
  localStorage.clear();
  service.mockReset().mockResolvedValue({ ok: true, status: 204 });
  vi.stubGlobal("fetch", service);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  // jsdom no lo tiene y el cuadro de texto lo escucha para ajustar su altura.
  Object.defineProperty(document, "fonts", { value: new EventTarget(), configurable: true });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

async function render() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <MantineProvider env="test">
        <ReportText subject={subject} />
      </MantineProvider>,
    ),
  );
  const click = (text: string) =>
    act(async () =>
      [...document.querySelectorAll("button")].find((b) => b.textContent === text)!.click(),
    );
  return { click };
}

test("sends nothing until asked, and then the text with the comment", async () => {
  const { click } = await render();
  await click("Coach.Doubtful");
  expect(document.body.textContent).toContain("Coach.Doubtful.Privacy");
  expect(service).not.toHaveBeenCalled();

  const input = document.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
      input,
      " Falta el plan ",
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Coach.Doubtful.Send");
  expect(sent()).toEqual([
    { ...subject, id: expect.any(String), comment: "Falta el plan", appVersion: "1.0.40" },
  ]);

  // Quitar la marca no envía nada más.
  await click("Coach.Doubtful.Marked");
  await click("Coach.Doubtful");
  expect(service).toHaveBeenCalledTimes(1);
});

test("keeps the report until the service has it", async () => {
  service.mockRejectedValue(new TypeError("offline"));
  const { click } = await render();
  await click("Coach.Doubtful");
  await click("Coach.Doubtful.Send");
  service.mockResolvedValue({ ok: false, status: 503 });
  await sendPending();

  service.mockResolvedValue({ ok: true, status: 204 });
  await sendPending();
  await sendPending();
  const ids = sent().map(({ id }) => id);
  expect(ids).toHaveLength(3);
  expect(new Set(ids).size).toBe(1);
});

test("does not insist on a report the service refuses", async () => {
  service.mockResolvedValue({ ok: false, status: 400 });
  const { click } = await render();
  await click("Coach.Doubtful");
  await click("Coach.Doubtful.Send");
  await sendPending();
  expect(service).toHaveBeenCalledTimes(1);
});
