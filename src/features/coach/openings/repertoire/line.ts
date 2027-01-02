/** `1.e4 c5 2.Cf3`: una línea desde la posición inicial. */
export function formatLine(line: string[], moveText: (san: string) => string): string {
    return line
        .map((san, ply) => `${ply % 2 === 0 ? `${ply / 2 + 1}.` : ""}${moveText(san)}`)
        .join(" ");
}

/** `2.Cf3` o `2...d6`: la jugada que viene tras `plies` medias jugadas. */
export function formatMove(plies: number, text: string): string {
    return `${Math.floor(plies / 2) + 1}${plies % 2 === 0 ? "." : "..."}${text}`;
}
