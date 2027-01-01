import type { TFunction } from "i18next";
import type { Side } from "./contract";

const DAY = 24 * 60 * 60;

type Outcome = "win" | "loss" | "draw" | "unfinished";

/** Resultado para `player`. */
export function outcomeFor(result: string, player: Side): Outcome {
    if (result === "1/2-1/2") return "draw";
    if (result !== "1-0" && result !== "0-1") return "unfinished";
    return (result === "1-0") === (player === "white") ? "win" : "loss";
}

/** `600+5` es `10+5` y `1/86400`, un día por jugada. Los demás formatos se dejan como están. */
export function formatTimeControl(control: string | null | undefined, t: TFunction): string | null {
    if (!control || control === "-") return null;
    const days = Number(/^1\/(\d+)$/.exec(control)?.[1]) / DAY;
    if (days > 0 && Number.isInteger(days)) return t("Coach.Games.DaysPerMove", { count: days });
    const match = /^(\d+)(?:\+(\d+))?$/.exec(control);
    if (!match) return control;
    return `${Number(match[1]) / 60}+${match[2] ?? 0}`;
}

/** `75` segundos es `1:15`. */
export function formatClock(seconds: number): string {
    const whole = Math.floor(seconds);
    const [hours, minutes] = [Math.floor(whole / 3600), Math.floor((whole % 3600) / 60)];
    const padded = (value: number) => String(value).padStart(2, "0");
    return hours > 0
        ? `${hours}:${padded(minutes)}:${padded(whole % 60)}`
        : `${minutes}:${padded(whole % 60)}`;
}

/** Tiempo de espera aproximado, en minutos enteros. */
export function formatDuration(seconds: number): string {
    const minutes = Math.round(seconds / 60);
    if (minutes < 1) return "< 1 min";
    const hours = Math.floor(minutes / 60);
    if (hours === 0) return `${minutes} min`;
    return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
}
