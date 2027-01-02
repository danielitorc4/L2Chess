import { atom, useAtomValue, type PrimitiveAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { sessionsAtom } from "@/state/atoms";
import type { Session } from "@/utils/session";

/** Las cuentas que En Croissant agrupa bajo el mismo nombre de jugador. */
export type Profile = {
    name: string;
    sessions: Session[];
    /** Sus cuentas, como `chesscom:ana`. */
    accounts: string[];
};

function accountOf(session: Session): string {
    return session.lichess
        ? `lichess:${session.lichess.username.toLowerCase()}`
        : `chesscom:${session.chessCom?.username.toLowerCase()}`;
}

export const profilesAtom = atom((get): Profile[] => {
    const profiles = new Map<string, Profile>();
    for (const session of get(sessionsAtom)) {
        const name =
            session.player || session.lichess?.username || session.chessCom?.username || "";
        const profile = profiles.get(name) ?? { name, sessions: [], accounts: [] };
        profile.sessions.push(session);
        profile.accounts.push(accountOf(session));
        profiles.set(name, profile);
    }
    return [...profiles.values()];
});

/** Una cuenta del perfil elegido y no su nombre, que se puede cambiar en Usuario. */
const chosenAccountAtom = atomWithStorage<string | null>("coach-profile", null, undefined, {
    getOnInit: true,
});

/** El perfil en uso. Si el elegido ya no existe, el primero. Se cambia por su nombre. */
export const activeProfileAtom = atom(
    (get): Profile | undefined => {
        const profiles = get(profilesAtom);
        const chosen = get(chosenAccountAtom);
        return profiles.find(({ accounts }) => accounts.includes(chosen ?? "")) ?? profiles[0];
    },
    (get, set, name: string) => {
        const profile = get(profilesAtom).find((candidate) => candidate.name === name);
        if (profile) set(chosenAccountAtom, profile.accounts[0]);
    },
);

/**
 * Cambia con el perfil, y también si le entra o le sale una cuenta. Como `key` de
 * una página, evita que queden a la vista datos del perfil anterior.
 */
export function useProfileKey(): string {
    return useAtomValue(activeProfileAtom)?.accounts.toSorted().join() ?? "";
}

/** Con qué nombres juega, en minúsculas. En un PGN puede aparecer el del perfil. */
export function playerNames(sessions: Session[]): string[] {
    const names = sessions.flatMap(({ lichess, chessCom, player }) => [
        lichess?.account.username,
        chessCom?.username,
        player,
    ]);
    return [...new Set(names.flatMap((name) => (name ? [name.toLowerCase()] : [])))];
}

/**
 * Un ajuste distinto en cada perfil. Se guarda por cuenta, para que no se pierda al
 * cambiar el nombre del perfil o quitarle una. Mientras no se elija, vale `shared`.
 */
export function atomPerProfile<T>(storageKey: string, shared: PrimitiveAtom<T>) {
    const savedAtom = atomWithStorage<Record<string, T>>(storageKey, {}, undefined, {
        getOnInit: true,
    });
    return atom(
        (get): T => {
            const saved = get(savedAtom);
            const account = get(activeProfileAtom)?.accounts.find((key) => key in saved);
            return account === undefined ? get(shared) : saved[account];
        },
        (get, set, value: T) => {
            const profile = get(activeProfileAtom);
            if (!profile) {
                set(shared, value);
                return;
            }
            const own = Object.fromEntries(profile.accounts.map((key) => [key, value]));
            set(savedAtom, { ...get(savedAtom), ...own });
        },
    );
}
