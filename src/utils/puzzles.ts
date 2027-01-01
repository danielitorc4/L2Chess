import { resolve } from "@tauri-apps/api/path";
import { readDir } from "@tauri-apps/plugin-fs";
import { commands, type PuzzleDatabaseInfo } from "@/bindings";
import { getPuzzlesDir } from "@/utils/directories";
import { unwrap } from "./unwrap";

export type Completion = "correct" | "incorrect" | "incomplete";

export interface Puzzle {
    id: number;
    fen: string;
    moves: string[];
    rating: number;
    rating_deviation: number;
    popularity: number;
    nb_plays: number;
    completion: Completion;
    timeSpent?: number;
    themes?: string[];
}

async function getPuzzleDatabase(name: string): Promise<PuzzleDatabaseInfo | null> {
    const puzzlesDir = await getPuzzlesDir();
    const path = await resolve(puzzlesDir, name);
    return unwrap(await commands.getPuzzleDbInfo(path));
}

export async function getPuzzleDatabases(): Promise<PuzzleDatabaseInfo[]> {
    const puzzlesDir = await getPuzzlesDir();
    const files = await readDir(puzzlesDir);
    const dbs = files.filter((file) => /\.(duckdb|db3)$/i.test(file.name ?? ""));
    return (await Promise.allSettled(dbs.map((db) => getPuzzleDatabase(db.name)))).flatMap((r) =>
        r.status === "fulfilled" && r.value ? [r.value] : [],
    );
}

export async function installPuzzleDatabase(
    progressId: string,
    url: string,
    title: string,
): Promise<string> {
    const path = await resolve(await getPuzzlesDir(), `${title}.duckdb`);
    try {
        const download = await commands.downloadFile(progressId, url, path, null, null, null);
        if (download.status === "error") throw new Error(download.error);
        // download_file guarda lo que llegue, también una página de error del servidor.
        const info = await commands.getPuzzleDbInfo(path);
        if (info.status === "error" || !info.data) {
            await commands.deletePuzzleDatabase(path);
            throw new Error("The downloaded file is not a puzzle database");
        }
        return path;
    } finally {
        // Si no, una base borrada seguiría saliendo como instalada hasta reiniciar.
        await commands.clearProgress(progressId);
    }
}
