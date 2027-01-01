import { notifications } from "@mantine/notifications";
import { ask } from "@tauri-apps/plugin-dialog";
import { error } from "@tauri-apps/plugin-log";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import type { TFunction } from "i18next";
import { atom, getDefaultStore, useAtomValue } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import useSWR, { useSWRConfig } from "swr";

const KEY = "app-update";
const HOUR = 60 * 60 * 1000;

/** Porcentaje descargado; nulo si no se está actualizando. */
const progressAtom = atom<number | null>(null);
const store = getDefaultStore();

function showFailure(t: TFunction, cause: unknown) {
    const message = cause instanceof Error ? cause.message : String(cause);
    void error(`Update failed: ${message}`);
    notifications.show({ title: t("Coach.Update.Failed"), message, color: "red" });
}

async function install(update: Update, t: TFunction) {
    const accepted = await ask(t("Coach.Update.Confirm"), {
        title: t("Coach.Update.Available", { version: update.version }),
    });
    if (!accepted || store.get(progressAtom) !== null) return;
    store.set(progressAtom, 0);
    try {
        let total = 0;
        let received = 0;
        // En Windows, el instalador cierra la app y la vuelve a abrir.
        await update.downloadAndInstall((event) => {
            if (event.event === "Started") total = event.data.contentLength ?? 0;
            if (event.event === "Progress") {
                received += event.data.chunkLength;
                if (total > 0) store.set(progressAtom, Math.floor((100 * received) / total));
            }
        });
        await relaunch();
    } catch (cause) {
        showFailure(t, cause);
    } finally {
        store.set(progressAtom, null);
    }
}

/** La versión nueva publicada en GitHub, si la hay. Se busca al abrir la app y cada hora. */
export function useAvailableUpdate() {
    const { data } = useSWR(KEY, () => check(), {
        refreshInterval: HOUR,
        revalidateOnFocus: false,
        shouldRetryOnError: false,
        // Sin conexión no se avisa: nadie ha pedido nada. Se vuelve a mirar más tarde.
        onError: (cause) => void error(`Failed to check for updates: ${cause}`),
    });
    return data;
}

/** La misma versión, con su instalación y cuánto lleva descargado. */
export function useUpdate() {
    const { t } = useTranslation();
    const update = useAvailableUpdate();
    const progress = useAtomValue(progressAtom, { store });
    return { update, progress, install: (found: Update) => install(found, t) };
}

/** Busca ahora, a petición del usuario, y responde también si no hay nada nuevo. */
export function useLookForUpdate() {
    const { t } = useTranslation();
    const { mutate } = useSWRConfig();
    return useCallback(async () => {
        if (store.get(progressAtom) !== null) return;
        try {
            const found = await check();
            void mutate(KEY, found, { revalidate: false });
            if (found) await install(found, t);
            else notifications.show({ message: t("Coach.Update.UpToDate") });
        } catch (cause) {
            showFailure(t, cause);
        }
    }, [mutate, t]);
}
