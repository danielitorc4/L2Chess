import { getTimeControl } from "@/utils/timeControl";
import type { StoredGame } from "./library";

export const PACES = [
    "bullet",
    "blitz",
    "rapid",
    "classical",
    "correspondence",
    "unknown",
] as const;
export type Pace = (typeof PACES)[number];

/**
 * Cuánto cuenta una partida al juzgar cómo juega el usuario. Con poco tiempo, un
 * error dice más de la prisa que de lo que sabe. Sin ritmo conocido, la mitad.
 */
export const PACE_WEIGHT: Record<Pace, number> = {
    bullet: 0.1,
    blitz: 0.5,
    rapid: 1,
    classical: 1,
    correspondence: 1,
    unknown: 0.5,
};

/** Cada página clasifica a su manera: se respeta la de origen, que es la que ve el usuario. */
export function paceOf({ game, source }: Pick<StoredGame, "game" | "source">): Pace {
    const control = game.time_control;
    if (!control || !/^(-|1\/\d+|\d+(\+\d+)?)$/.test(control)) return "unknown";
    const pace = getTimeControl(source === "chesscom" ? "Chess.com" : null, control);
    if (pace === "daily") return "correspondence";
    return pace === "ultra_bullet" ? "bullet" : pace;
}
