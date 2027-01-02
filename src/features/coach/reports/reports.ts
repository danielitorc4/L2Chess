import { getVersion } from "@tauri-apps/api/app";
import { error } from "@tauri-apps/plugin-log";
import { getDefaultStore } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useEffect } from "react";
import type { EngineLine, Grade, Language, Level } from "../contract";

/** El servicio de `reports/`. */
const REPORTS_URL = "https://l2chess-reports.l2chess.workers.dev";

export const MAX_COMMENT = 1000;

/** Qué se reporta. No lleva nada que identifique al usuario. */
export type ReportSubject = {
    kind: "explanation" | "idea" | "card";
    /** En las explicaciones, antes de la jugada; en los textos de aperturas, la que se ve. */
    fen: string;
    /** En UCI, solo en las explicaciones. */
    move: string | null;
    language: Language;
    text: string;
    /** Con esto las reglas repiten la explicación sin volver a llamar al motor. */
    level: Level | null;
    grade: Grade | null;
    lines: EngineLine[] | null;
};

type Report = ReportSubject & { id: string; comment: string; appVersion: string };

const store = getDefaultStore();

/** Lo que aún no ha llegado al servicio, para enviarlo cuando haya conexión. */
const pendingAtom = atomWithStorage<Report[]>("coach-pending-reports", [], undefined, {
    getOnInit: true,
});

/**
 * Textos de aperturas ya marcados; las explicaciones lo guardan en `coach.db`.
 * Por texto, para que una ficha corregida se pueda volver a marcar.
 */
export const reportedTextsAtom = atomWithStorage<string[]>("coach-reported-texts", [], undefined, {
    getOnInit: true,
});

export async function sendReport(subject: ReportSubject, comment: string) {
    const report: Report = {
        ...subject,
        id: crypto.randomUUID(),
        comment: comment.trim(),
        appVersion: await getVersion(),
    };
    store.set(pendingAtom, [...store.get(pendingAtom), report]);
    await sendPending();
}

export async function sendPending() {
    for (const report of store.get(pendingAtom)) {
        try {
            // Como texto, el navegador no hace antes una consulta de CORS.
            const { ok, status } = await fetch(REPORTS_URL, {
                method: "POST",
                body: JSON.stringify(report),
                signal: AbortSignal.timeout(15_000),
            });
            // Lo que el servicio rechaza por su contenido lo rechazaría siempre.
            if (!ok && status !== 400 && status !== 413) throw new Error(`HTTP ${status}`);
        } catch (cause) {
            // Nadie espera la respuesta: se vuelve a intentar al abrir la app o con otro envío.
            void error(`Failed to send a report: ${cause}`);
            return;
        }
        store.set(
            pendingAtom,
            store.get(pendingAtom).filter(({ id }) => id !== report.id),
        );
    }
}

/** Envía lo que quedó pendiente. Se usa una sola vez, en la raíz de la app. */
export function usePendingReports() {
    useEffect(() => void sendPending(), []);
}
