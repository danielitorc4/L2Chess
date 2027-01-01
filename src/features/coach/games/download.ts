import { fetch } from "@tauri-apps/plugin-http";
import { apiHeaders } from "@/utils/http";
import { type DownloadedGame, readGames } from "./pgn";

const DAY = 24 * 60 * 60 * 1000;

async function get(url: string, headers?: Record<string, string>) {
    const response = await fetch(url, { headers: apiHeaders(headers) });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} (${url})`);
    return response;
}

/**
 * Partidas terminadas desde la última guardada. No usa `downloadLichess` de En
 * Croissant porque no pide los relojes ni avisa si la descarga falla.
 *
 * Lichess filtra por fecha de inicio. Por eso se pide algo de más: una partida
 * empezada antes que la última guardada pudo terminar después. Las repetidas se
 * descartan al importar.
 */
export async function downloadLichessGames(
    username: string,
    last: number | null,
    token?: string,
): Promise<DownloadedGame[]> {
    const live = "ultraBullet,bullet,blitz,rapid,classical";
    const request = async (perfType: string, since: number | null) => {
        const query = new URLSearchParams({ perfType, rated: "true", clocks: "true" });
        if (since !== null) query.set("since", String(since));
        const response = await get(`https://lichess.org/api/games/user/${username}?${query}`, {
            Accept: "application/x-chess-pgn",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        });
        return readGames(await response.text());
    };
    if (last === null) return request(`${live},correspondence`, null);
    // Una detrás de otra: Lichess solo admite una descarga a la vez.
    const recent = await request(live, last - DAY);
    return [...recent, ...(await request("correspondence", last - 365 * DAY))];
}

/**
 * Igual que la anterior, para Chess.com. Sus archivos mensuales agrupan las
 * partidas por fecha de fin, y se leen en serie porque bloquea las peticiones
 * simultáneas.
 */
export async function downloadChessComGames(
    username: string,
    last: number | null,
): Promise<DownloadedGame[]> {
    const base = `https://api.chess.com/pub/player/${username.toLowerCase()}/games/archives`;
    const { archives } = (await (await get(base)).json()) as { archives: string[] };
    const from = last === null ? "" : new Date(last - DAY).toISOString().slice(0, 7);
    const games: DownloadedGame[] = [];
    for (const archive of archives) {
        const month = archive.split("/").slice(-2).join("-");
        if (month < from) continue;
        const response = (await (await get(archive)).json()) as {
            games: { pgn?: string | null; rules: string }[];
        };
        for (const game of response.games) {
            if (game.rules === "chess" && game.pgn) games.push(...readGames(game.pgn));
        }
    }
    return games;
}
