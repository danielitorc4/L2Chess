import { createInstance, type TFunction } from "i18next";
import { beforeAll, expect, test, vi } from "vitest";
import type { NormalizedGame } from "@/bindings";
import es from "@/translation/es-ES.json";
import type { Fact, FactKind, GameReview, Mistake, Side } from "../../contract";
import { gameNotes, keyMistake, noteTexts, themeOf } from "../notes";

vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn(async () => {}) }));
vi.mock("@/state/atoms", async () => {
    const { atom } = await import("jotai");
    return {
        databaseConversionStateAtom: atom({}),
        enginesAtom: atom([]),
        sessionsAtom: atom([]),
    };
});
vi.mock("../library", () => ({}));
vi.mock("@/bindings", () => ({ commands: {} }));

let t: TFunction;
beforeAll(async () => {
    const i18n = createInstance();
    t = await i18n.init({
        lng: "es-ES",
        resources: { "es-ES": es },
        keySeparator: false,
        nsSeparator: false,
        interpolation: { escapeValue: false },
    });
});

const game = (result: string, time_control: string | null = "300+0") =>
    ({
        white: "Ana",
        black: "Berta",
        result,
        time_control,
        fen: "",
        date: "2027.01.01",
        time: "10:00:00",
        moves: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5",
    }) as unknown as NormalizedGame;

/** Una partida de Lichess. */
const stored = (...args: Parameters<typeof game>) => ({
    game: game(...args),
    source: "lichess" as const,
});

const fact = (kind: FactKind["type"], line: number, favors: Side, weight = 0.8) =>
    ({ id: "f1", kind: { type: kind }, favors, weight, evidence: { line, ply: 1 } }) as Fact;

/**
 * Seis medias jugadas de una partida del blanco. `chances` es la probabilidad
 * del blanco antes de la primera y tras cada una.
 */
function review(chances: number[], facts: Record<number, Fact[]> = {}): GameReview {
    const fens = [
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        "",
        "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
        "",
        "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
    ];
    const uci = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5"];
    const moves = uci.map((move, ply) => {
        const own = (chance: number) => (ply % 2 === 0 ? chance : 100 - chance);
        const [winChanceBest, winChancePlayed] = [own(chances[ply]), own(chances[ply + 1])];
        const drop = winChanceBest - winChancePlayed;
        const grade = drop >= 15 ? "blunder" : drop >= 10 ? "mistake" : "good";
        return {
            ply,
            move,
            best: move,
            highlight: null,
            score: { type: "cp", value: 0 },
            verdict: { grade, winChanceBest, winChancePlayed },
        } as const;
    });
    const mistakes = moves
        .filter(({ ply, verdict }) => ply % 2 === 0 && verdict.grade !== "good")
        .map(({ ply, move, verdict }): Mistake => ({
            ply,
            move,
            verdict,
            fen: fens[ply],
            phase: "opening",
            clock: 100 - 20 * ply,
            missedOpportunity: false,
            moment: true,
            lines: [],
            facts: facts[ply] ?? [],
        }));
    return {
        key: "k",
        player: "white",
        opening: "Italian Game",
        assisted: false,
        engine: "sf",
        moves,
        mistakes,
    };
}

const texts = (result: string, analysed: GameReview) =>
    noteTexts(gameNotes(stored(result), analysed), t, (san) => san);

test("tells where a lost game was decided and why", () => {
    const analysed = review([52, 52, 50, 30, 55, 20, 20], {
        2: [fact("fork", 0, "black")],
        4: [fact("forcedMate", 1, "white")],
    });
    // La primera caída no cuenta: el rival devolvió la partida.
    expect(texts("0-1", analysed)).toEqual([
        "Apertura: Italian Game.",
        "El momento decisivo fue 3.Bc4: pasaste de un 55 % a un 20 % de probabilidad de ganar y ya no volviste a la igualdad.",
        "Cometiste 2 errores importantes.",
        "1 error llegó con menos de 30 segundos en el reloj.",
        "Los siguientes datos solo cuentan los errores con tiempo para pensar.",
        // Ni el mate que se escapó ni la fase: uno de los dos errores fue por apuro.
        "1 error permitió una táctica del rival.",
    ]);
    expect(keyMistake(gameNotes(stored("0-1"), analysed))?.ply).toBe(4);
});

test("does not invent a turning point", () => {
    // Se pierde la igualdad poco a poco: ninguna jugada la explica sola.
    expect(gameNotes(stored("0-1"), review([44, 41, 41, 38, 38, 35, 35])).turningPoint).toBeNull();
    // Perdió por otra causa: la posición seguía igualada.
    const even = gameNotes(stored("0-1"), review([50, 50, 50, 50, 50, 50, 50]));
    expect(even).toMatchObject({ turningPoint: null, notLostAtEnd: 50, errors: [] });
});

test("notices missed wins and comebacks", () => {
    const slipped = gameNotes(stored("1/2-1/2"), review([50, 50, 80, 50, 50, 50, 50]));
    expect(slipped.turningPoint).toMatchObject({ type: "winMissed", mistake: { ply: 2 } });
    const comeback = gameNotes(stored("1-0"), review([50, 50, 50, 20, 60, 60, 90]));
    expect(comeback).toMatchObject({ comebackFrom: 20, turningPoint: null });
    // Sin jugada decisiva se explica el error más caro.
    expect(keyMistake(comeback)?.ply).toBe(2);
});

test("the clock only counts in games with a clock", () => {
    const analysed = review([50, 50, 50, 50, 50, 20, 20]);
    const hurried = (control: string | null) =>
        gameNotes(stored("0-1", control), analysed).errors.map((error) => error.lowClock);
    expect(hurried("300+3")).toEqual([true]);
    expect(hurried("60")).toEqual([false]);
    expect(hurried("1/86400")).toEqual([false]);
    expect(hurried(null)).toEqual([false]);
});

test("the kind of mistake comes from the facts that explain it", () => {
    const theme = (...facts: Fact[]) =>
        themeOf({ facts } as Mistake, { player: "white" } as GameReview);
    expect(theme(fact("forcedMate", 0, "black"))).toBe("allowedMate");
    expect(theme(fact("hangingPiece", 1, "white"))).toBe("missedTactic");
    expect(theme(fact("isolatedPawn", 0, "black"))).toBe("positional");
    expect(theme(fact("fork", 0, "black", 0.5), fact("weakSquare", 1, "white", 0.6))).toBe(
        "positional",
    );
    // Lo que favorece al jugador en su propia jugada no explica el fallo.
    expect(theme(fact("fork", 0, "white"), fact("fork", 1, "white", 0.1))).toBe("unclear");
});

test("mistakes without time to think weigh less", () => {
    // El más caro llega con 20 segundos de 300: se explica el otro.
    const analysed = review([50, 50, 50, 35, 50, 10, 90]);
    const notes = gameNotes(stored("1-0"), analysed);
    expect(notes.errors.map(({ lowClock }) => lowClock)).toEqual([false, true]);
    expect(keyMistake(notes)?.ply).toBe(2);
    const bullet = noteTexts(gameNotes(stored("1-0", "60"), analysed), t, (san) => san);
    expect(bullet).toContain(
        "Es una partida bullet: con tan poco tiempo, los fallos dicen menos de tu juego.",
    );
    expect(noteTexts(notes, t, (san) => san).join()).not.toContain("bullet");
});
