import { exists, remove, writeTextFile } from "@tauri-apps/plugin-fs";
import { resolve } from "@tauri-apps/api/path";
import { commands, events, type NormalizedGame } from "@/bindings";
import { getDatabasesDir } from "@/utils/directories";
import { query_games } from "@/utils/db";
import type { Session } from "@/utils/session";
import type { Side } from "../contract";
import { playerNames } from "../profiles";
import { downloadChessComGames, downloadLichessGames } from "./download";
import { reviewInterest } from "./pace";
import { type DownloadedGame, gameKey, readGames, sideOf, startTime } from "./pgn";

export type Source = "lichess" | "chesscom" | "pgn";

export type StoredGame = {
    /** La misma que `GameReview.key`. */
    key: string;
    source: Source;
    game: NormalizedGame;
    /** Nulo si no se reconoce a ningún usuario conectado. */
    player: Side | null;
};

/** Lo que se enseña de cada origen. Las anteriores siguen en la base. */
const LIST_SIZE = 200;
/** Hasta dónde se buscan partidas largas: entre muchas cortas, las últimas no bastan. */
const SEARCH_SIZE = 1000;

type Library = { source: Source; title: string; file: string };

async function library(source: Source, username: string): Promise<Library> {
    // Los nombres de En Croissant, para compartir la base con sus pantallas.
    const suffix = { lichess: "Lichess", chesscom: "Chess.com", pgn: "" }[source];
    const name = source === "pgn" ? "l2chess_pgn" : `${username}_${source}`;
    return {
        source,
        title: `${username} ${suffix}`.trim(),
        file: await resolve(await getDatabasesDir(), `${name}.duckdb`),
    };
}

function accounts(sessions: Session[]) {
    return sessions.flatMap((session) => [
        ...(session.lichess
            ? [
                  {
                      source: "lichess" as const,
                      username: session.lichess.account.username,
                      token: session.lichess.accessToken,
                  },
              ]
            : []),
        ...(session.chessCom
            ? [
                  {
                      source: "chesscom" as const,
                      username: session.chessCom.username,
                      token: undefined,
                  },
              ]
            : []),
    ]);
}

/** Importa las partidas nuevas de cada cuenta. Devuelve los fallos, por cuenta. */
export async function syncAccounts(sessions: Session[]): Promise<string[]> {
    const errors: string[] = [];
    for (const { source, username, token } of accounts(sessions)) {
        // Mueve el indicador de la tarjeta de la cuenta, en Inicio.
        const notify = (finished: boolean) =>
            events.progressEvent.emit({
                id: `${source}_${username}`,
                progress: finished ? 100 : 0,
                finished,
            });
        await notify(false);
        try {
            const target = await library(source, username);
            const last = await lastGameDate(target);
            const batches =
                source === "lichess"
                    ? downloadLichessGames(username, last, token)
                    : downloadChessComGames(username, last);
            for await (const games of batches) await save(target, games);
        } catch (error) {
            errors.push(`${username}: ${error instanceof Error ? error.message : String(error)}`);
        } finally {
            await notify(true);
        }
    }
    return errors;
}

export async function importPgnText(text: string): Promise<number> {
    return save(await library("pgn", "PGN"), readGames(text));
}

/** Guarda las que no estaban. Devuelve cuántas eran nuevas. */
async function save(target: Library, games: DownloadedGame[]): Promise<number> {
    const known = await knownKeys(target, games);
    const added = games.filter((game) => {
        if (known.has(game.key)) return false;
        known.add(game.key);
        return true;
    });
    if (added.length === 0) return 0;

    const file = target.file.replace(/\.duckdb$/, "_new.pgn");
    await writeTextFile(file, added.map((game) => game.pgn).join("\n"));
    try {
        check(await commands.convertPgn([file], target.file, null, target.title, null));
    } finally {
        await remove(file);
    }
    return added.length;
}

async function knownKeys(target: Library, games: DownloadedGame[]): Promise<Set<string>> {
    if (games.length === 0 || !(await exists(target.file))) return new Set();
    const dates = games.map((game) => game.date);
    const undated = dates.includes("");
    const { data } = await query_games(target.file, {
        start_date: undated ? null : dates.reduce((a, b) => (a < b ? a : b)),
        options: { skipCount: true, sort: "id", direction: "asc" },
    });
    return new Set(data.map(gameKey));
}

async function latest(target: Library, count: number): Promise<NormalizedGame[]> {
    if (!(await exists(target.file))) return [];
    const { data } = await query_games(target.file, {
        options: { skipCount: true, page: 1, pageSize: count, sort: "date", direction: "desc" },
    });
    return data;
}

async function lastGameDate(target: Library): Promise<number | null> {
    const [game] = await latest(target, 1);
    if (!game?.date) return null;
    return startTime(game.date, game.time);
}

/**
 * Las últimas partidas de cada origen de un perfil y las que más interesa analizar,
 * de la más reciente a la más antigua. De las importadas de un PGN se quitan las de
 * los demás perfiles; las que no son de ninguno salen en todos.
 */
export async function storedGames(profile: Session[], all: Session[]): Promise<StoredGame[]> {
    const own = accounts(profile);
    const names = playerNames(profile);
    const others = playerNames(all).filter((name) => !names.includes(name));
    const isForeign = ({ white, black }: NormalizedGame) => {
        const players = [white.toLowerCase(), black.toLowerCase()];
        const plays = (candidates: string[]) => players.some((name) => candidates.includes(name));
        return plays(others) && !plays(names);
    };
    const libraries = await Promise.all([
        ...own.map(({ source, username }) => library(source, username)),
        library("pgn", "PGN"),
    ]);
    const lists = await Promise.all(
        libraries.map(async (target) => {
            const { source } = target;
            const games = (await latest(target, SEARCH_SIZE)).filter((game) => !isForeign(game));
            const useful = games
                .toSorted((a, b) => reviewInterest(b) - reviewInterest(a))
                .slice(0, LIST_SIZE);
            return [...new Set([...games.slice(0, LIST_SIZE), ...useful])].map((game) => ({
                key: gameKey(game),
                source,
                game,
                player: sideOf(game, names),
            }));
        }),
    );
    const played = ({ game }: StoredGame) => `${game.date ?? ""} ${game.time ?? ""}`;
    // La misma partida puede estar en una cuenta y en un PGN importado. Queda la de
    // la cuenta, que va antes y conserva el origen.
    const unique = new Map<string, StoredGame>();
    for (const game of lists.flat()) {
        if (!unique.has(game.key)) unique.set(game.key, game);
    }
    return [...unique.values()].sort((a, b) => played(b).localeCompare(played(a)));
}

function check<T>(result: { status: "ok"; data: T } | { status: "error"; error: string }): T {
    if (result.status === "error") throw new Error(result.error);
    return result.data;
}
