// @vitest-environment node
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Chess, makeUci } from "chessops";
import { makeFen } from "chessops/fen";
import { parsePgn } from "chessops/pgn";
import { parseSan } from "chessops/san";
import { expect, test } from "vitest";
import { type Card, replay } from "../src/features/coach/openings/ideas/card";
import { CARDS } from "../src/features/coach/openings/ideas/catalog";
import { cardLines, prefix } from "../src/features/coach/openings/ideas/check";

/**
 * Los dos controles que no caben en cada prueba: el motor y las partidas de
 * maestros. Solo se ejecutan a mano, y su resultado queda en `evidence.json`:
 * `STOCKFISH=ruta MASTERS=carpeta-con-pgn pnpm test openings-evidence`
 */
const { STOCKFISH, MASTERS } = process.env;
const EVIDENCE = new URL("../src/features/coach/openings/ideas/evidence.json", import.meta.url)
    .pathname;
const DEPTH = 17;
const ENGINES = 4;
/** Medio peón. */
const MAX_LOSS = 50;
/** Lo que tiene que costar caer en una trampa: más que una jugada imprecisa. */
const MIN_BLUNDER = 75;
/** Con esta ventaja, otra jugada más rápida no quita mérito a la elegida. */
const WINNING = 300;
const MIN_GAMES = 5;
const MAX_PLIES = 80;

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
        async score(fen: string) {
            process.stdin.write(`position fen ${fen}\ngo depth ${DEPTH}\n`);
            return until("bestmove");
        },
        quit: () => process.kill(),
    };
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
                const score = position.isEnd()
                    ? position.isCheckmate()
                        ? -10000
                        : 0
                    : await stockfish.score(makeFen(position.toSetup()));
                scores.set(key, score);
            }
            stockfish.quit();
        }),
    );
    return scores;
}

/** Jugadas y posiciones de las partidas entre maestros: títulos de MI o GM, o 2400 de Elo. */
function masterGames() {
    const games: { moves: string[]; keys: string[] }[] = [];
    const seen = new Set<string>();
    const strong = (title?: string, elo?: string) =>
        title === "GM" || title === "IM" || Number(elo) >= 2400;
    for (const file of readdirSync(MASTERS!)) {
        for (const game of parsePgn(readFileSync(`${MASTERS}/${file}`, "utf8"))) {
            const { headers } = game;
            if (headers.has("FEN")) continue;
            if (!strong(headers.get("WhiteTitle"), headers.get("WhiteElo"))) continue;
            if (!strong(headers.get("BlackTitle"), headers.get("BlackElo"))) continue;
            const position = Chess.default();
            const moves: string[] = [];
            const keys: string[] = [];
            for (const { san } of game.moves.mainline()) {
                const move = parseSan(position, san);
                if (!move || moves.length >= MAX_PLIES) break;
                position.play(move);
                moves.push(makeUci(move));
                if (moves.length <= 30) keys.push(keyOf(position));
            }
            const id = `${headers.get("White")}|${headers.get("Black")}|${moves.join("")}`;
            if (moves.length < 10 || seen.has(id)) continue;
            seen.add(id);
            games.push({ moves, keys });
        }
    }
    return games;
}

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
        if (pending.length === 0) return;
        const games = masterGames();
        console.log(`${games.length} master games`);
        const problems: string[] = [];
        const scores = await evaluate(pending.flatMap(cardLines));
        const scoreOf = (position: Chess) => scores.get(keyOf(position))!;

        const checkMoves = (line: string, from: number, error?: number) => {
            for (const [index, { before, after, number, san }] of replay(line).entries()) {
                if (index < from) continue;
                // Quien ha caído en la trampa ya no tiene buenas jugadas: cuentan las del otro.
                if (error !== undefined && index >= error && (index - error) % 2 === 1) continue;
                const played = -scoreOf(after);
                const loss = scoreOf(before) - played;
                if (index + 1 === error) {
                    if (loss < MIN_BLUNDER)
                        problems.push(`${line}: ${number}${san} only loses ${loss}`);
                } else if (loss > MAX_LOSS && played < WINNING) {
                    problems.push(`${line}: ${number}${san} loses ${loss}`);
                }
            }
        };

        for (const card of pending) {
            const found = problems.length;
            for (const line of cardLines(card).slice(0, 1 + card.others.length))
                checkMoves(line, card.start);
            for (const { line } of card.maneuvers) checkMoves(line, card.start);
            for (const { line, error } of card.traps) checkMoves(line, error - 1, error);
            checkMoves(card.mistake.line, card.mistake.error);

            const own = new Set(
                [prefix(card.main, card.start + 1), ...(card.also ?? [])].map((line) =>
                    keyOf(replay(line).pop()!.after),
                ),
            );
            const ofCard = games.filter(({ keys }) => keys.some((key) => own.has(key)));
            const maneuvers = card.maneuvers.map((maneuver) => countGames(maneuver, ofCard));
            maneuvers.forEach((count, i) => {
                if (count < MIN_GAMES)
                    problems.push(`${card.id}: ${card.maneuvers[i].line} in ${count} games`);
            });
            console.log(card.id, ofCard.length, maneuvers);
            if (problems.length === found)
                evidence[card.id] = { games: ofCard.length, maneuvers, lines: cardLines(card) };
        }
        writeFileSync(EVIDENCE, `${JSON.stringify(evidence, null, 2)}\n`);
        expect(problems).toEqual([]);
    },
    3_600_000,
);

/** Partidas donde ese bando hace las jugadas de la maniobra en ese orden, aunque haya otras en medio. */
function countGames({ line, from, by }: Card["maneuvers"][number], games: { moves: string[] }[]) {
    const side = by === "white" ? 0 : 1;
    const wanted = replay(line)
        .slice(from)
        .filter(({ isWhite }) => isWhite === (by === "white"))
        .map(({ uci }) => uci);
    return games.filter(({ moves }) => {
        let next = 0;
        for (let i = side; i < moves.length && next < wanted.length; i += 2)
            if (moves[i] === wanted[next]) next++;
        return next === wanted.length;
    }).length;
}
