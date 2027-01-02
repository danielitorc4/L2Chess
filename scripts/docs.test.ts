import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const RULES = ".claude/rules";
const guides = readdirSync(RULES).map((name) => `${RULES}/${name}`);
const index = readFileSync("AGENTS.md", "utf8");

/** Rutas citadas entre comillas invertidas, desde la raíz del repositorio. */
function citedPaths(text: string): string[] {
    const cited = [...text.matchAll(/`([^`\s]+)`/g)].map((match) => match[1]);
    return cited.filter((path) => /^(src|src-tauri|scripts|public|\.github|\.claude)\//.test(path));
}

test.each(["AGENTS.md", "README.md", ...guides])("%s cites files that exist", (file) => {
    const missing = citedPaths(readFileSync(file, "utf8")).filter((path) => !existsSync(path));
    expect(missing).toEqual([]);
});

// Sin `paths`, o si ya no llevan a ningún archivo, la guía se carga siempre o nunca.
test.each(guides)("%s is in the index and loads with its area", (file) => {
    expect(index).toContain(`\`${file.slice(RULES.length + 1)}\``);
    // Git para Windows descarga los archivos con CRLF.
    const header = /^---\r?\npaths:\r?\n([\s\S]*?)---\r?\n/.exec(readFileSync(file, "utf8"))![1];
    const patterns = [...header.matchAll(/"(.+)"/g)].map((match) => match[1]);
    expect(patterns.length).toBeGreaterThan(0);
    expect(patterns.filter((pattern) => globSync(pattern).length === 0)).toEqual([]);
});

// Se carga en todas las tareas. Si no cabe algo, su sitio es la guía de su zona.
test("the instructions every task loads stay short", () => {
    expect(index.length).toBeLessThan(8000);
});
