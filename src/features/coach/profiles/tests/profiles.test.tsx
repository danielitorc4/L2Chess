import { MantineProvider } from "@mantine/core";
import { atom, getDefaultStore } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { sessionsAtom } from "@/state/atoms";
import type { Session } from "@/utils/session";
import { activeProfileAtom, atomPerProfile, playerNames, profilesAtom } from "..";
import { UseProfileButton } from "../ProfileMenu";

vi.mock("@/state/atoms", async () => ({ sessionsAtom: (await import("jotai")).atom([]) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const store = getDefaultStore();
const chessCom = (username: string, player?: string) =>
  ({ player, chessCom: { username } }) as Session;
const lichess = (username: string, player?: string) =>
  ({ player, lichess: { username, account: { username } } }) as Session;
const active = () => store.get(activeProfileAtom)?.name;

beforeEach(() => {
  store.set(sessionsAtom, [
    chessCom("danielitorc2", "Danielitorc4"),
    chessCom("Quaarkz"),
    lichess("Otra", "Danielitorc4"),
  ]);
  store.set(activeProfileAtom, "Danielitorc4");
});

test("accounts with the same player name are one profile", () => {
  expect(store.get(profilesAtom).map(({ name, accounts }) => [name, accounts])).toEqual([
    ["Danielitorc4", ["chesscom:danielitorc2", "lichess:otra"]],
    ["Quaarkz", ["chesscom:quaarkz"]],
  ]);
  expect(playerNames(store.get(activeProfileAtom)!.sessions)).toEqual([
    "danielitorc2",
    "danielitorc4",
    "otra",
  ]);
});

test("renaming the profile in use keeps it, and removing it goes back to the first", () => {
  store.set(activeProfileAtom, "Quaarkz");
  store.set(sessionsAtom, [chessCom("danielitorc2", "Danielitorc4"), chessCom("Quaarkz", "Nuevo")]);
  expect(active()).toBe("Nuevo");
  store.set(sessionsAtom, [chessCom("danielitorc2", "Danielitorc4")]);
  expect(active()).toBe("Danielitorc4");
});

test("a setting is shared until each profile chooses its own", () => {
  const shared = atom("intermediate");
  const level = atomPerProfile("test-levels", shared);
  store.set(level, "beginner");
  store.set(activeProfileAtom, "Quaarkz");
  expect(store.get(level)).toBe("intermediate");
  store.set(level, "advanced");
  store.set(activeProfileAtom, "Danielitorc4");
  expect(store.get(level)).toBe("beginner");

  // Sin cuentas no hay perfil y se guarda donde siempre.
  store.set(sessionsAtom, []);
  store.set(level, "expert");
  expect(store.get(shared)).toBe("expert");
});

test("a profile is chosen with its button, which only appears when there are several", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(() => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <MantineProvider>
        <UseProfileButton name="Quaarkz" />
      </MantineProvider>,
    ),
  );
  await act(async () => container.querySelector("button")!.click());
  expect(active()).toBe("Quaarkz");
  expect(container.textContent).toContain("Coach.Profile.InUse");
  await act(async () => store.set(sessionsAtom, [chessCom("Quaarkz")]));
  expect(container.querySelector("button")).toBeNull();
});
