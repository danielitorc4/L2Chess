import { type Card, createEmptyCard, fsrs, Rating, State } from "ts-fsrs";

const scheduler = fsrs();

/** El día local en formato `AAAA-MM-DD`, como lo espera la cola. */
export function localDay(date: Date): string {
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Cuándo vuelve un ejercicio practicado `today`. `card` es la que devolvió la
 * vez anterior.
 *
 * FSRS propone repetir a los pocos minutos lo nuevo y lo fallado. Aquí se va por
 * días enteros, sin horas: un fallo vuelve al día siguiente como pronto.
 */
export function nextReview(
    card: string | null,
    correct: boolean,
    today: string,
): { card: string; due: string } {
    const now = new Date(`${today}T00:00Z`);
    const current = card ? (JSON.parse(card) as Card) : createEmptyCard(now);
    const next = scheduler.repeat(current, now)[correct ? Rating.Good : Rating.Again].card;
    const days = next.scheduled_days || scheduler.next_interval(next.stability, next.elapsed_days);
    const due = new Date(now);
    due.setUTCDate(due.getUTCDate() + days);
    return {
        card: JSON.stringify({ ...next, due, scheduled_days: days, state: State.Review }),
        due: due.toISOString().slice(0, 10),
    };
}

/** `sábado, 2 de enero`. */
export function formatDay(day: string, language: string): string {
    return new Date(`${day}T00:00`).toLocaleDateString(language, {
        weekday: "long",
        day: "numeric",
        month: "long",
    });
}
