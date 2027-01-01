import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { UpdateButton } from "../UpdateButton";
import { useLookForUpdate } from "../updates";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { ask, check, notify, relaunch } = vi.hoisted(() => ({
  ask: vi.fn(),
  check: vi.fn(),
  notify: vi.fn(),
  relaunch: vi.fn(),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ ask }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch }));
vi.mock("@tauri-apps/plugin-log", () => ({ error: async () => undefined }));
vi.mock("@mantine/notifications", () => ({ notifications: { show: notify } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "es-ES" }, t: (key: string) => key }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  window.matchMedia = (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as never;
});

function Menu() {
  const lookNow = useLookForUpdate();
  return <button id="menu" onClick={() => void lookNow()} />;
}

async function show() {
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(() => act(() => root.unmount()));
  await act(async () =>
    root.render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <MantineProvider>
          <UpdateButton className="update" />
          <Menu />
        </MantineProvider>
      </SWRConfig>,
    ),
  );
  const button = () => container.querySelector<HTMLButtonElement>(".update");
  return { button, menu: container.querySelector<HTMLButtonElement>("#menu")! };
}

const click = (button: HTMLButtonElement) => act(async () => button.click());

test("without a new version there is no button", async () => {
  check.mockResolvedValue(null);
  const { button, menu } = await show();
  expect(button()).toBeNull();

  await click(menu);
  expect(notify).toHaveBeenCalledWith({ message: "Coach.Update.UpToDate" });
});

test("a failed check at startup stays silent, but not one the user asked for", async () => {
  check.mockRejectedValue(new Error("offline"));
  const { button, menu } = await show();
  expect(button()).toBeNull();
  expect(notify).not.toHaveBeenCalled();

  await click(menu);
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "offline" }));
});

test("nothing is installed without the user's yes", async () => {
  const downloadAndInstall = vi.fn();
  check.mockResolvedValue({ version: "1.0.22", downloadAndInstall });
  ask.mockResolvedValue(false);
  const { button } = await show();

  await click(button()!);
  expect(ask).toHaveBeenCalledOnce();
  expect(downloadAndInstall).not.toHaveBeenCalled();
});

test("the button shows the progress and comes back if the download fails", async () => {
  let fail!: (cause: Error) => void;
  const downloadAndInstall = vi.fn((onEvent: (event: object) => void) => {
    onEvent({ event: "Started", data: { contentLength: 200 } });
    onEvent({ event: "Progress", data: { chunkLength: 90 } });
    return new Promise<void>((_, reject) => (fail = reject));
  });
  check.mockResolvedValue({ version: "1.0.22", downloadAndInstall });
  ask.mockResolvedValue(true);
  const { button } = await show();

  await click(button()!);
  expect(button()!.textContent).toMatch(/^45\s?%$/);
  expect(button()!.disabled).toBe(true);

  await act(async () => fail(new Error("cut")));
  expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: "cut" }));
  expect(button()!.disabled).toBe(false);
  expect(relaunch).not.toHaveBeenCalled();
});
