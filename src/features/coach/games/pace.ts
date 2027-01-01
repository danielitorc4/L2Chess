import { getTimeControl } from "@/utils/timeControl";
import type { NormalizedGame } from "@/bindings";
import type { StoredGame } from "./library";
import { startTime } from "./pgn";

export const PACES = [
    "bullet",
    "blitz",
    "rapid",
    "classical",
    "correspondence",
    "unknown",
] as const;
export type Pace = (typeof PACES)[number];

/** Tiempo por jugador, en segundos, de la partida que vale 1. */
const UNIT = 600;
/** Cuanto mayor, menos cuentan las cortas y más tarda el peso en frenarse. */
const SLOWDOWN = 1800;
/** Jugadas de una partida media, para contar el incremento y los días por jugada. */
const MOVES = 40;
/** Sin ritmo conocido no se puede calcular: algo menos que una de cinco minutos. */
const UNKNOWN_WEIGHT = 0.5;
/** En este tiempo, el interés de analizar una partida baja a la mitad. */
const HALF_LIFE = 180 * 24 * 60 * 60 * 1000;

/**
 * Cuánto cuenta una partida al juzgar cómo juega el usuario: con poco tiempo, un
 * error dice más de la prisa que de lo que sabe. Crece con el tiempo por jugador,
 * deprisa al principio y cada vez menos: una de 10 minutos vale 1 y ninguna llega a 4.
 */
export function gameWeight(control: string | null | undefined): number {
    const time = estimatedTime(control);
    if (time === null) return UNKNOWN_WEIGHT;
    const curve = (seconds: number) => seconds / (seconds + SLOWDOWN);
    return curve(time) / curve(UNIT);
}

/** `300+3`, `1/172800` (segundos por jugada), `40/7200:3600` o `-`, sin límite. */
function estimatedTime(control: string | null | undefined): number | null {
    // Sin límite cuenta como una semana por jugada.
    if (control === "-") return MOVES * 7 * 24 * 60 * 60;
    const match = /^(?:(\d+)\/)?(\d+)(?:\+(\d+))?(?::.*)?$/.exec(control ?? "");
    if (!match) return null;
    const [, moves, seconds, increment] = match;
    const base = moves ? (MOVES / Number(moves)) * Number(seconds) : Number(seconds);
    const time = base + MOVES * Number(increment ?? 0);
    return Number.isFinite(time) && time > 0 ? time : null;
}

/**
 * Para ordenar qué partidas analizar antes: cuenta el peso, pero también que sea
 * reciente. Es un logaritmo, así que el orden entre dos no cambia con los días.
 */
export function reviewInterest(game: NormalizedGame): number {
    const start = startTime(game.date ?? "", game.time) ?? 0;
    return Math.log2(gameWeight(game.time_control)) + start / HALF_LIFE;
}

/** Solo para elegir qué ver: el peso no depende de estos nombres. Cada página clasifica a su manera: se respeta la de origen, que es la que ve el usuario. */
export function paceOf({ game, source }: Pick<StoredGame, "game" | "source">): Pace {
    const control = game.time_control;
    if (!control || !/^(-|1\/\d+|\d+(\+\d+)?)$/.test(control)) return "unknown";
    const pace = getTimeControl(source === "chesscom" ? "Chess.com" : null, control);
    if (pace === "daily") return "correspondence";
    return pace === "ultra_bullet" ? "bullet" : pace;
}
