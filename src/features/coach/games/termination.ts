import { fetch } from "@tauri-apps/plugin-http";
import { apiHeaders } from "@/utils/http";
import type { GameHeaders } from "@/utils/treeReducer";

/**
 * Pregunta a Lichess o a Chess.com cómo acabó una partida, porque las bases de
 * En Croissant no guardan la etiqueta `Termination`. Nulo si no es de ninguno de
 * los dos o no aparece. Solo se pide al llegar a la última jugada.
 */
export async function fetchTermination(headers: GameHeaders): Promise<string | null> {
    const lichessId = /^https:\/\/lichess\.org\/(?:game\/)?(\w{8})/.exec(headers.site)?.[1];
    if (lichessId) {
        const pgn = await get(
            `https://lichess.org/game/export/${lichessId}?moves=false`,
            "application/x-chess-pgn",
        );
        return tag(await pgn.text(), "Termination");
    }

    const { white, date, time } = headers;
    if (headers.site !== "Chess.com" || !white || !date || !time) return null;
    // Los archivos van por mes de fin. Una partida por días que acabó en otro mes
    // que el de inicio no se encuentra, y se queda sin motivo.
    const month = date.slice(0, 7).replace(".", "/");
    const player = encodeURIComponent(white.toLowerCase());
    const response = await get(
        `https://api.chess.com/pub/player/${player}/games/${month}`,
        "application/json",
    );
    const { games } = (await response.json()) as { games: { pgn?: string | null }[] };
    const played = games.find(
        ({ pgn }) =>
            pgn &&
            tag(pgn, "UTCDate") === date &&
            tag(pgn, "UTCTime") === time &&
            tag(pgn, "Black") === headers.black,
    );
    return played ? tag(played.pgn!, "Termination") : null;
}

async function get(url: string, accept: string): Promise<Response> {
    const response = await fetch(url, { headers: apiHeaders({ Accept: accept }) });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText} (${url})`);
    return response;
}

function tag(pgn: string, name: string): string | null {
    return new RegExp(`^\\[${name} "(.*)"\\]`, "m").exec(pgn)?.[1] ?? null;
}
