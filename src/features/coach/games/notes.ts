import { useAtomValue } from "jotai";
import { makeSan } from "chessops/san";
import { parseUci } from "chessops";
import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import useSWRImmutable from "swr/immutable";
import { commands } from "@/bindings";
import { positionFromFen } from "@/utils/chessops";
import type { FactKind, GamePhase, GameReview, Grade, Mistake } from "../contract";
import { coachLanguage, coachLevelAtom, engineAtom } from "../explain";
import { useOpeningName } from "../openings/names/names";
import type { StoredGame } from "./library";
import { paceOf } from "./pace";
import { toReview } from "./pgn";

/** Por debajo, en probabilidad de ganar, la posición ya no está igualada. */
const LOST = 40;
const BETTER = 60;
/** Ventaja que se da por ganada, y su contraria. */
export const WINNING = 70;
/** Parte del tiempo inicial que se considera apuro. */
export const LOW_CLOCK = 0.1;
/** El mismo peso mínimo que exige la plantilla de Explicar para contar un hecho. */
const MIN_WEIGHT = 0.2;

export type Theme =
    | "allowedMate"
    | "missedMate"
    | "allowedTactic"
    | "missedTactic"
    | "positional"
    | "unclear";

const TACTICS = [
    "hangingPiece",
    "fork",
    "pin",
    "skewer",
    "discoveredAttack",
    "materialChange",
    "promotion",
] as const satisfies FactKind["type"][];

/** Lo que se repite de un error a otro y se puede practicar por separado. */
export type Motif = (typeof TACTICS)[number] | "mate";

/** Dónde se decidió: tras este fallo, el usuario ya no volvió a estar como antes. */
export type TurningPoint = { type: "lost" | "winMissed"; mistake: Mistake };

/**
 * Resumen de una partida. Se deduce del análisis guardado en vez de guardarse
 * aparte: vale para las ya analizadas y, si cambia un criterio, para todas a la vez.
 */
export type GameNotes = {
    opening: string | null;
    /** Casi todo se juega deprisa: los fallos dicen poco. */
    bullet: boolean;
    /** Probabilidad de ganar del usuario al acabar la apertura, si acabó. */
    afterOpening: number | null;
    turningPoint: TurningPoint | null;
    /** Perdió, pero la posición final aún tenía esta probabilidad. */
    notLostAtEnd: number | null;
    /** Ganó tras haber bajado hasta esta probabilidad. */
    comebackFrom: number | null;
    /** Errores y errores graves. Las imprecisiones no cuentan. */
    errors: { mistake: Mistake; theme: Theme; lowClock: boolean }[];
    /** La fase con más errores que las demás, si la hay. Sin contar los apuros de reloj. */
    worstPhase: GamePhase | null;
    missedOpportunities: number;
    /** Segundos por debajo de los cuales se considera que hay apuro. */
    lowClockLimit: number | null;
};

export function gameNotes(
    { game, source }: Pick<StoredGame, "game" | "source">,
    review: GameReview,
): GameNotes {
    const isOwn = (ply: number) => ply % 2 === firstOwnPly;
    const { initialFen, middlegamePly } = toReview(game, review.player).review;
    const starts = initialFen?.split(" ")[1] === "b" ? "black" : "white";
    const firstOwnPly = starts === review.player ? 0 : 1;
    // Siempre la del usuario, tras cada jugada.
    const chances = review.moves.map(({ verdict }, ply) =>
        isOwn(ply) ? verdict.winChancePlayed : 100 - verdict.winChancePlayed,
    );
    const last = chances.at(-1) ?? 50;
    const won = game.result === (review.player === "white" ? "1-0" : "0-1");
    const drawn = game.result === "1/2-1/2";
    const lost = !won && !drawn && game.result !== "*";

    const fallBelow = (limit: number) => {
        const ply = review.moves.findLastIndex(
            ({ verdict }, ply) => isOwn(ply) && verdict.winChanceBest >= limit,
        );
        const recovered = chances.slice(Math.max(ply, 0)).some((chance) => chance >= limit);
        return recovered ? undefined : review.mistakes.find((mistake) => mistake.ply === ply);
    };
    const decisive = lost ? fallBelow(LOST) : drawn ? fallBelow(WINNING) : undefined;
    const lowest = Math.min(...chances);

    const lowClockLimit = lowClock(game.time_control);
    const errors = review.mistakes.filter(isError).map((mistake) => ({
        mistake,
        theme: themeOf(mistake, review),
        lowClock: lowClockLimit !== null && mistake.clock !== null && mistake.clock < lowClockLimit,
    }));

    return {
        opening: review.opening,
        bullet: paceOf({ game, source }) === "bullet",
        afterOpening: middlegamePly ? (chances[middlegamePly - 1] ?? null) : null,
        turningPoint: decisive ? { type: lost ? "lost" : "winMissed", mistake: decisive } : null,
        notLostAtEnd: lost && last >= LOST ? last : null,
        comebackFrom: won && lowest <= 100 - WINNING ? lowest : null,
        errors,
        worstPhase: worstPhase(
            errors.filter((e) => !e.lowClock).map(({ mistake }) => mistake.phase),
        ),
        missedOpportunities: review.mistakes.filter((m) => m.missedOpportunity).length,
        lowClockLimit,
    };
}

/** Qué clase de fallo fue, según el hecho de más peso que lo explica. */
export function themeOf(mistake: Mistake, review: GameReview): Theme {
    return causeOf(mistake, review).theme;
}

export function causeOf(
    { facts }: Mistake,
    { player }: GameReview,
): { theme: Theme; motif: Motif | null } {
    // Lo que consigue el rival con la jugada hecha o lo que daba la mejor.
    const causes = facts.filter(
        ({ evidence, favors, weight }) =>
            weight >= MIN_WEIGHT &&
            (evidence.line === 0 ? favors !== player : evidence.line === 1 && favors === player),
    );
    if (causes.length === 0) return { theme: "unclear", motif: null };
    const { kind, evidence } = causes.reduce((a, b) => (b.weight > a.weight ? b : a));
    const allowed = evidence.line === 0;
    if (kind.type === "forcedMate") {
        return { theme: allowed ? "allowedMate" : "missedMate", motif: "mate" };
    }
    const motif = TACTICS.find((tactic) => tactic === kind.type);
    if (motif) return { theme: allowed ? "allowedTactic" : "missedTactic", motif };
    return { theme: "positional", motif: null };
}

/** Las imprecisiones no cuentan como error. */
export function isError({ verdict }: Mistake): boolean {
    return isErrorGrade(verdict.grade);
}

export function isErrorGrade(grade: Grade): boolean {
    return grade === "mistake" || grade === "blunder";
}

/** Segundos iniciales. Nulo en las partidas sin reloj o por días. */
export function initialClock(control: string | null | undefined): number | null {
    const match = /^(\d+)(?:\+\d+)?$/.exec(control ?? "");
    return match && Number(match[1]) > 0 ? Number(match[1]) : null;
}

function lowClock(control: string | null | undefined): number | null {
    const initial = initialClock(control);
    return initial === null ? null : initial * LOW_CLOCK;
}

function worstPhase(phases: GamePhase[]): GamePhase | null {
    const count = (phase: GamePhase) => phases.filter((other) => other === phase).length;
    const [first, second] = (["opening", "middlegame", "endgame"] as const)
        .map((phase) => ({ phase, errors: count(phase) }))
        .sort((a, b) => b.errors - a.errors);
    return first.errors >= 2 && first.errors > second.errors ? first.phase : null;
}

/**
 * El fallo que más interesa explicar: el decisivo o, si no lo hubo, el más caro.
 * Los cometidos sin tiempo solo se eligen si no hay otros.
 */
export function keyMistake({ turningPoint, errors }: GameNotes): Mistake | null {
    if (turningPoint) return turningPoint.mistake;
    const drop = ({ verdict }: Mistake) => verdict.winChanceBest - verdict.winChancePlayed;
    const calm = errors.filter((error) => !error.lowClock);
    return (calm.length > 0 ? calm : errors)
        .map(({ mistake }) => mistake)
        .reduce<Mistake | null>((a, b) => (a && drop(a) >= drop(b) ? a : b), null);
}

/** Las notas en frases. `moveText` escribe una jugada en la notación del usuario. */
export function noteTexts(
    notes: GameNotes,
    t: TFunction,
    moveText: (san: string) => string,
): string[] {
    const percent = Math.round;
    const texts: string[] = [];
    const { opening, afterOpening, turningPoint, errors, worstPhase: phase } = notes;

    if (opening) texts.push(t("Coach.Notes.Opening", { opening }));
    if (afterOpening !== null) {
        const chance = percent(afterOpening);
        if (afterOpening >= BETTER) texts.push(t("Coach.Notes.OpeningBetter", { chance }));
        else if (afterOpening <= LOST) texts.push(t("Coach.Notes.OpeningWorse", { chance }));
        else texts.push(t("Coach.Notes.OpeningEqual", { chance }));
    }
    if (turningPoint) {
        const { mistake, type } = turningPoint;
        const values = {
            move: moveName(mistake, moveText),
            before: percent(mistake.verdict.winChanceBest),
            after: percent(mistake.verdict.winChancePlayed),
        };
        texts.push(
            type === "lost"
                ? t("Coach.Notes.TurningPoint", values)
                : t("Coach.Notes.WinMissed", values),
        );
    }
    if (notes.notLostAtEnd !== null) {
        texts.push(t("Coach.Notes.NotLost", { chance: percent(notes.notLostAtEnd) }));
    }
    if (notes.comebackFrom !== null) {
        texts.push(t("Coach.Notes.Comeback", { chance: percent(notes.comebackFrom) }));
    }

    if (errors.length === 0) {
        texts.push(t("Coach.Notes.NoErrors"));
        return texts;
    }
    texts.push(t("Coach.Notes.Errors", { count: errors.length }));
    if (notes.missedOpportunities > 0) {
        texts.push(t("Coach.Notes.Missed", { count: notes.missedOpportunities }));
    }
    if (notes.bullet) texts.push(t("Coach.Notes.Bullet"));

    // Un fallo sin tiempo para pensar no dice en qué falla el usuario: se cuenta aparte.
    const calm = errors.filter((error) => !error.lowClock);
    const times = (theme: Theme) => calm.filter((error) => error.theme === theme).length;
    const themes = [
        [times("allowedMate"), "Coach.Notes.AllowedMate"],
        [times("missedMate"), "Coach.Notes.MissedMate"],
        [times("allowedTactic"), "Coach.Notes.AllowedTactic"],
        [times("missedTactic"), "Coach.Notes.MissedTactic"],
        [times("positional"), "Coach.Notes.Positional"],
    ] as const;
    const details = themes.flatMap(([count, key]) => (count > 0 ? [t(key, { count })] : []));
    if (phase === "opening") details.push(t("Coach.Notes.MostInOpening"));
    if (phase === "middlegame") details.push(t("Coach.Notes.MostInMiddlegame"));
    if (phase === "endgame") details.push(t("Coach.Notes.MostInEndgame"));

    const hurried = errors.length - calm.length;
    if (hurried > 0) {
        const seconds = Math.round(notes.lowClockLimit ?? 0);
        texts.push(t("Coach.Notes.LowClock", { count: hurried, seconds }));
        if (details.length > 0) texts.push(t("Coach.Notes.WithTime"));
    }
    return [...texts, ...details];
}

/** `23.Rd1` o `23...Rd8`. */
function moveName({ fen, move }: Mistake, moveText: (san: string) => string): string {
    const [position] = positionFromFen(fen);
    const parsed = parseUci(move);
    if (!position || !parsed) return move;
    const dots = position.turn === "white" ? "." : "...";
    return `${position.fullmoves}${dots}${moveText(makeSan(position, parsed))}`;
}

/**
 * Las notas de una partida analizada. `explanation` explica el fallo que más
 * importó, con el texto de Explicar, que aprovecha el análisis guardado.
 */
export function useGameNotes(
    stored: StoredGame,
    review: GameReview,
    moveText: (san: string) => string,
): { notes: GameNotes; texts: string[]; explanation: string | null } {
    const { t, i18n } = useTranslation();
    const level = useAtomValue(coachLevelAtom);
    const engine = useAtomValue(engineAtom);
    const language = coachLanguage(i18n.language);
    const openingName = useOpeningName();
    const notes = useMemo(() => gameNotes(stored, review), [stored, review]);
    const mistake = keyMistake(notes);

    const { data } = useSWRImmutable(
        engine && mistake
            ? ["coach-note", engine.path, mistake.fen, mistake.move, level, language]
            : null,
        async () => {
            const { fen, move } = mistake!;
            const request = { fen, move, level, language };
            const result = await commands.explainMove(engine!, request);
            if (result.status === "error") throw new Error(result.error);
            return result.data.explanation.sentences.map(({ text }) => text).join(" ");
        },
        { shouldRetryOnError: false },
    );
    const named = { ...notes, opening: notes.opening && openingName(notes.opening) };
    return { notes, texts: noteTexts(named, t, moveText), explanation: data || null };
}
