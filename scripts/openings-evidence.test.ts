// @vitest-environment node
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Chess } from "chessops";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { expect, test } from "vitest";
import { type Card, replay } from "../src/features/coach/openings/ideas/card";
import { CARDS, COMMON } from "../src/features/coach/openings/ideas/catalog";
import { cardLines, prefix } from "../src/features/coach/openings/ideas/check";

/**
 * Los dos controles que no caben en cada prueba: el motor y las partidas de
 * maestros. Solo se ejecutan a mano, y su resultado queda en `evidence.json`:
 * `STOCKFISH=ruta MASTERS=partidas.txt pnpm test openings-evidence`
 */
const { STOCKFISH, MASTERS } = process.env;
const EVIDENCE = new URL("../src/features/coach/openings/ideas/evidence.json", import.meta.url)
    .pathname;
const DEPTH = 17;
/** Lo que no pasa se mira otra vez más a fondo, antes de darlo por malo. */
const RECHECK_DEPTH = 24;
const ENGINES = 4;
/** Medio peón. */
const MAX_LOSS = 50;
/** La jugada que da nombre a la apertura sí puede costar más, como en un gambito: la ficha lo dice. */
const MAX_OPENING_LOSS = 100;
/** Lo que tiene que costar caer en una trampa: más que una jugada imprecisa. */
const MIN_BLUNDER = 75;
/** Con esta ventaja, otra jugada más rápida no quita mérito a la elegida. */
const WINNING = 300;
const MIN_GAMES = 5;
/** Hasta qué jugada se busca la apertura en una partida. */
const KEYED_PLIES = 30;

function engine() {
    const process = spawn(STOCKFISH!);
    const lines = createInterface({ input: process.stdout })[Symbol.asyncIterator]();
    const until = async (start: string) => {
        let score = 0;
        for (;;) {
            const line: string = (await lines.next()).value;
            const found = / score (cp|mate) (-?\d+)/.exec(line);
            if (found)
                score =
                    found[1] === "cp" ? Number(found[2]) : Number(found[2]) > 0 ? 10000 : -10000;
            if (line.startsWith(start)) return score;
        }
    };
    process.stdin.write("setoption name Threads value 1\nsetoption name Hash value 128\n");
    return {
        /** Centipeones para quien mueve. */
        async score(fen: string, depth = DEPTH) {
            process.stdin.write(`position fen ${fen}\ngo depth ${depth}\n`);
            return until("bestmove");
        },
        quit: () => process.kill(),
    };
}

async function scoreWith(stockfish: ReturnType<typeof engine>, position: Chess, depth?: number) {
    if (position.isCheckmate()) return -10000;
    if (position.isEnd()) return 0;
    return stockfish.score(makeFen(position.toSetup()), depth);
}

/** Cada posición se analiza una vez; lo que pierde una jugada es la diferencia entre la de antes y la de después. */
async function evaluate(lines: string[]) {
    const positions = new Map(
        lines
            .flatMap(replay)
            .flatMap(({ before, after }) => [before, after])
            .map((position) => [keyOf(position), position]),
    );
    const scores = new Map<string, number>();
    const pending = [...positions];
    await Promise.all(
        Array.from({ length: ENGINES }, async () => {
            const stockfish = engine();
            for (let next = pending.pop(); next; next = pending.pop()) {
                const [key, position] = next;
                scores.set(key, await scoreWith(stockfish, position));
            }
            stockfish.quit();
        }),
    );
    return scores;
}

/** Partidas entre maestros: una por línea, en SAN y ordenadas, para no repetir las jugadas comunes. */
function masterGames() {
    const games: { line: string; keys: string[] }[] = [];
    const path: { san: string; key: string; position: Chess }[] = [];
    for (const line of readFileSync(MASTERS!, "utf8").trim().split("\n")) {
        const opening = line.split(" ", KEYED_PLIES);
        const shared = opening.findIndex((san, i) => path[i]?.san !== san);
        path.length = shared < 0 ? opening.length : shared;
        for (const san of opening.slice(path.length)) {
            const position = (path[path.length - 1]?.position ?? Chess.default()).clone();
            position.play(parseSan(position, san)!);
            path.push({ san, key: keyOf(position), position });
        }
        games.push({ line, keys: path.map(({ key }) => key) });
    }
    return games;
}

const unsuffixed = (san: string) => san.replace(/[+#]$/, "");

/** Tablero y turno: mucho más barato que escribir el FEN de cada posición. */
function keyOf({ board, turn }: Chess): string {
    const { white, pawn, knight, bishop, rook, queen, king } = board;
    return [white, pawn, knight, bishop, rook, queen, king]
        .map(({ lo, hi }) => `${lo},${hi}`)
        .concat(turn)
        .join();
}

test.runIf(STOCKFISH && MASTERS)(
    "the engine and the master games support every card",
    async () => {
        const evidence = JSON.parse(readFileSync(EVIDENCE, "utf8"));
        const pending = CARDS.filter(
            (card) => JSON.stringify(evidence[card.id]?.lines) !== JSON.stringify(cardLines(card)),
        );
        const common = Object.keys(COMMON);
        const pendingCommon = common.filter((line) => !evidence.common?.lines.includes(line));
        if (pending.length + pendingCommon.length === 0) return;
        const games = masterGames();
        console.log(`${games.length} master games`);
        const problems: string[] = [];
        const scores = await evaluate([...pending.flatMap(cardLines), ...pendingCommon]);
        const scoreOf = (position: Chess) => scores.get(keyOf(position))!;

        const deeper = engine();
        const problemOf = (loss: number, played: number, isError: boolean, isFirst: boolean) => {
            if (isError) return loss < MIN_BLUNDER && `only loses ${loss}`;
            return (
                loss > (isFirst ? MAX_OPENING_LOSS : MAX_LOSS) &&
                played < WINNING &&
                `loses ${loss}`
            );
        };
        const checkMoves = async (line: string, from: number, error?: number, naming = from) => {
            for (const [index, { before, after, number, san }] of replay(line).entries()) {
                if (index < from) continue;
                // Quien ya ha fallado no tiene buenas jugadas: cuentan las del otro.
                if (error !== undefined && index >= error && (index - error) % 2 === 1) continue;
                const played = -scoreOf(after);
                const role = [index + 1 === error, index === naming] as const;
                if (!problemOf(scoreOf(before) - played, played, ...role)) continue;
                const again = -(await scoreWith(deeper, after, RECHECK_DEPTH));
                const loss = (await scoreWith(deeper, before, RECHECK_DEPTH)) - again;
                const problem = problemOf(loss, again, ...role);
                if (problem) problems.push(`${line}: ${number}${san} ${problem}`);
            }
        };

        for (const line of pendingCommon)
            await checkMoves(line, line.split(" ").length - 1, undefined, -1);
        if (problems.length === 0) evidence.common = { lines: common };

        for (const card of pending) {
            const found = problems.length;
            for (const line of cardLines(card).slice(0, 1 + card.others.length))
                await checkMoves(line, card.start);
            for (const { line } of card.maneuvers ?? []) await checkMoves(line, card.start);
            for (const { line, error } of card.traps ?? [])
                await checkMoves(line, error - 1, error);
            await checkMoves(card.mistake.line, card.mistake.error - 1, card.mistake.error);

            const own = new Set(
                [prefix(card.main, card.start + 1), ...(card.also ?? [])].map((line) =>
                    keyOf(replay(line).pop()!.after),
                ),
            );
            const ofCard = games.filter(({ keys }) => keys.some((key) => own.has(key)));
            const maneuvers = (card.maneuvers ?? []).map((maneuver) =>
                countGames(maneuver, ofCard),
            );
            maneuvers.forEach((count, i) => {
                if (count < MIN_GAMES)
                    problems.push(`${card.id}: ${card.maneuvers![i].line} in ${count} games`);
            });
            console.log(card.id, ofCard.length, maneuvers);
            if (problems.length === found)
                evidence[card.id] = { games: ofCard.length, maneuvers, lines: cardLines(card) };
        }
        deeper.quit();
        writeFileSync(EVIDENCE, `${JSON.stringify(evidence, null, 2)}\n`);
        expect(problems).toEqual([]);
    },
    3_600_000,
);

/** Partidas donde ese bando hace las jugadas de la maniobra en ese orden, aunque haya otras en medio. */
function countGames(
    { line, from, by }: NonNullable<Card["maneuvers"]>[number],
    games: { line: string }[],
) {
    const side = by === "white" ? 0 : 1;
    const wanted = replay(line)
        .slice(from)
        .filter(({ isWhite }) => isWhite === (by === "white"))
        .map(({ san }) => unsuffixed(san));
    return games.filter((game) => {
        const moves = game.line.split(" ");
        let next = 0;
        for (let i = side; i < moves.length && next < wanted.length; i += 2)
            if (unsuffixed(moves[i]) === wanted[next]) next++;
        return next === wanted.length;
    }).length;
}
