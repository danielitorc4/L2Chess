import { Chess, type Color } from "chessops";
import { INITIAL_FEN, makeFen } from "chessops/fen";
import { makePgn, parseComment, parsePgn, type Game, type PgnNodeData } from "chessops/pgn";
import { parseSan } from "chessops/san";
import type { NormalizedGame } from "@/bindings";
import { headersToPGN, uciNormalize } from "@/utils/chess";
import { positionFromFen } from "@/utils/chessops";
import { getGamePhases } from "@/utils/phase";
import type { GameToReview, Side } from "../contract";

/** Una partida recién descargada, aún sin guardar. */
export type DownloadedGame = {
    key: string;
    date: string;
    startedAt: number | null;
    pgn: string;
};

export function readGames(pgn: string): DownloadedGame[] {
    return parsePgn(pgn)
        .filter((game) => game.headers.has("White") && game.moves.children.length > 0)
        .map((game) => {
            const header = (name: string) => game.headers.get(name);
            const date = completeDate(header("UTCDate") ?? header("Date"));
            // Sin fecha, la base tampoco guarda la hora.
            const time = date ? (header("UTCTime") ?? header("Time")) : null;
            return {
                key: makeKey(header("White") ?? "", header("Black") ?? "", date, time, () =>
                    mainline(game),
                ),
                date,
                startedAt: startTime(date, time),
                pgn: makePgn(game),
            };
        });
}

/**
 * Identifica una partida por jugadores y hora de inicio, que no cambian si se
 * vuelve a descargar. Los id de la base sí cambian.
 */
export function gameKey(game: NormalizedGame): string {
    return makeKey(game.white, game.black, game.date ?? "", game.time, () =>
        parsePgn(game.moves).flatMap(mainline),
    );
}

function makeKey(
    white: string,
    black: string,
    date: string,
    time: string | null | undefined,
    moves: () => string[],
): string {
    const key = [white, black, `${date} ${time || MIDNIGHT}`].join("|").toLowerCase();
    // La base guarda como medianoche las partidas sin hora: ahí la fecha no basta.
    return time && time !== MIDNIGHT ? key : `${key}|${moves().join(" ")}`;
}

const MIDNIGHT = "00:00:00";

/** En milisegundos. Nulo si no hay fecha. */
export function startTime(date: string, time: string | null | undefined): number | null {
    const value = Date.parse(`${date.replaceAll(".", "-")}T${time || MIDNIGHT}Z`);
    return Number.isNaN(value) ? null : value;
}

/** Rellena las fechas incompletas igual que la base: `2026.??.??` es `2026.01.01`. */
function completeDate(date: string | undefined): string {
    return date && /^\d{4}\./.test(date) ? date.replaceAll("??", "01") : "";
}

function mainline(game: Game<PgnNodeData>): string[] {
    return [...game.moves.mainline()].map((move) => move.san.replace(/[+#!?]+$/, ""));
}

/**
 * Prepara una partida de la base para analizarla. Falla si no se puede leer.
 * `fens` son las posiciones, para buscar el nombre de la apertura.
 */
export function toReview(
    game: NormalizedGame,
    player: Side,
): { review: GameToReview; fens: string[] } {
    const [start] = positionFromFen(game.fen || INITIAL_FEN);
    const parsed = parsePgn(game.moves).at(0);
    // En las partidas por días, Chess.com anota el tiempo gastado, no el restante.
    const hasClocks = !game.time_control?.startsWith("1/");
    if (!start || !parsed) throw new Error("Unreadable game");

    const position = start.clone();
    const positions: Chess[] = [position.clone()];
    const moves: string[] = [];
    const clocks: (number | null)[] = [];
    for (const node of parsed.moves.mainline()) {
        const move = parseSan(position, node.san);
        if (!move) throw new Error(`Illegal move: ${node.san}`);
        moves.push(uciNormalize(position, move));
        const clock = node.comments?.map((text) => parseComment(text).clock).find((c) => c != null);
        clocks.push(clock ?? null);
        position.play(move);
        positions.push(position.clone());
    }

    const { middlegamePly, endgamePly } = getGamePhases(positions);
    const review = {
        key: gameKey(game),
        initialFen: game.fen && game.fen !== INITIAL_FEN ? game.fen : null,
        moves,
        clocks: hasClocks && clocks.some((clock) => clock !== null) ? clocks : [],
        player,
        middlegamePly,
        endgamePly,
        opening: null,
        assisted: false,
    };
    return { review, fens: positions.map((p) => makeFen(p.toSetup())) };
}

export function sideOf(game: NormalizedGame, usernames: string[]): Side | null {
    const names = usernames.map((name) => name.toLowerCase());
    const plays = (color: Color) => names.includes(game[color].toLowerCase());
    if (plays("white") === plays("black")) return null;
    return plays("white") ? "white" : "black";
}

export function gamePgn(game: NormalizedGame): string {
    const start = game.fen && game.fen !== INITIAL_FEN ? `[SetUp "1"]\n[FEN "${game.fen}"]\n` : "";
    return `${headersToPGN(game)}${start}\n${game.moves} ${game.result}`;
}
