import { fetch } from "@tauri-apps/plugin-http";
import { apiHeaders } from "@/utils/http";
import { type DownloadedGame, readGames } from "./pgn";

const DAY = 24 * 60 * 60 * 1000;
const BATCH = 1000;

/** Lichess pide esperar un minuto entero tras un 429, y a Chess.com le basta. */
const BUSY_WAIT = 60 * 1000;
const MAX_WAITS = 3;

async function get(url: string, headers?: Record<string, string>) {
    for (let waits = 0; ; waits++) {
        const response = await fetch(url, { headers: apiHeaders(headers) });
        if (response.ok) return response;
        if (response.status !== 429 || waits === MAX_WAITS) {
            throw new Error(`${response.status} ${response.statusText} (${url})`);
        }
        await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT));
    }
}

/**
 * Partidas terminadas desde la última guardada, de la más antigua a la más
 * reciente. Llegan por lotes porque la primera descarga puede durar muchos
 * minutos: si se corta, la siguiente continúa donde quedó.
 *
 * No usa `downloadLichess` de En Croissant porque no pide los relojes ni avisa
 * si la descarga falla.
 */
export async function* downloadLichessGames(
    username: string,
    last: number | null,
    token?: string,
): AsyncGenerator<DownloadedGame[]> {
    // Lichess filtra por fecha de inicio. Se pide algo de más porque una partida
    // empezada antes que la última guardada pudo terminar después; las repetidas
    // se descartan al guardar. Las de por correspondencia duran meses y van aparte.
    const live = "ultraBullet,bullet,blitz,rapid,classical";
    const searches =
        last === null
            ? [{ perfType: `${live},correspondence`, since: 0 }]
            : [
                  { perfType: live, since: last - DAY },
                  { perfType: "correspondence", since: last - 365 * DAY },
              ];
    for (const { perfType, since } of searches) {
        let from = since;
        let received = BATCH;
        while (received === BATCH) {
            const query = new URLSearchParams({
                perfType,
                rated: "true",
                clocks: "true",
                sort: "dateAsc",
                max: String(BATCH),
                since: String(from),
            });
            const response = await get(`https://lichess.org/api/games/user/${username}?${query}`, {
                Accept: "application/x-chess-pgn",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            });
            const pgn = await response.text();
            const games = readGames(pgn);
            yield games;
            received = pgn.match(/^\[Event /gm)?.length ?? 0;
            from = Math.max(from + 1, ...games.slice(-1).map((game) => game.startedAt ?? 0));
        }
    }
}

/**
 * Igual que la anterior, para Chess.com. Sus archivos mensuales agrupan las
 * partidas por fecha de fin, y se leen en serie porque bloquea las peticiones
 * simultáneas.
 */
export async function* downloadChessComGames(
    username: string,
    last: number | null,
): AsyncGenerator<DownloadedGame[]> {
    const base = `https://api.chess.com/pub/player/${username.toLowerCase()}/games/archives`;
    const { archives } = (await (await get(base)).json()) as { archives: string[] };
    const from = last === null ? "" : new Date(last - DAY).toISOString().slice(0, 7);
    for (const archive of archives) {
        const month = archive.split("/").slice(-2).join("-");
        if (month < from) continue;
        const { games } = (await (await get(archive)).json()) as {
            games: { pgn?: string | null; rules: string }[];
        };
        yield games.flatMap(({ pgn, rules }) => (rules === "chess" && pgn ? readGames(pgn) : []));
    }
}
