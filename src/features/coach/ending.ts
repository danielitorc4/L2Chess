import type { Chess, Color } from "chessops";
import { INITIAL_FEN } from "chessops/fen";
import { atom, useAtom, useAtomValue } from "jotai";
import { useContext, useEffect } from "react";
import useSWRImmutable from "swr/immutable";
import { useStore } from "zustand";
import type { DrawReason, GameResult } from "@/bindings";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { currentTabAtom } from "@/state/atoms";
import type { TreeStoreState } from "@/state/store/tree";
import { positionFromFen } from "@/utils/chessops";
import type { GameHeaders, TreeNode } from "@/utils/treeReducer";
import { fetchTermination } from "./games/termination";

export type Ending =
    /** `win`: se sabe quién gana, pero no cómo. */
    | { type: "checkmate" | "resignation" | "timeout" | "win"; winner: Color }
    | { type: "draw"; reason: DrawReason | "timeout" | null };

const TERMINATION_TAG = "Termination";

/** Lo que se ve en el tablero, sin mirar la etiqueta de resultado. */
export function endingOnBoard(position: Chess): Ending | null {
    if (position.isCheckmate()) {
        return { type: "checkmate", winner: position.turn === "white" ? "black" : "white" };
    }
    if (position.isStalemate()) return { type: "draw", reason: "stalemate" };
    if (position.isInsufficientMaterial()) return { type: "draw", reason: "insufficientMaterial" };
    return null;
}

const DRAWS: [RegExp, DrawReason | "timeout"][] = [
    [/by timeout vs insufficient material$/, "timeout"],
    [/by insufficient material$/, "insufficientMaterial"],
    [/by stalemate$/, "stalemate"],
    [/by repetition$/, "threefoldRepetition"],
    [/by 50-move rule$/, "fiftyMoveRule"],
    [/by agreement$/, "agreement"],
];

/**
 * Cómo acabó una partida que no termina en mate. `termination` es la etiqueta
 * PGN: Chess.com la escribe como una frase y Lichess con los valores del
 * estándar. Lo que no se reconoce se queda sin motivo: no se supone.
 */
export function endingFromResult(
    result: GameHeaders["result"],
    termination: string | null | undefined,
): Ending | null {
    if (result === "*") return null;
    const text = termination ?? "";
    if (result === "1/2-1/2") {
        const reason = DRAWS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
        return { type: "draw", reason };
    }
    const winner = result === "1-0" ? "white" : "black";
    // Lichess usa `Normal` para mate y abandono, y aquí ya se sabe que no hay mate.
    if (/won by resignation$/.test(text) || text === "Normal") {
        return { type: "resignation", winner };
    }
    if (/won on time$/.test(text) || text === "Time forfeit") return { type: "timeout", winner };
    return { type: "win", winner };
}

/** Anota en la partida cómo ha acabado, con las mismas frases que Chess.com. */
export function noteTermination({ headers, setHeaders }: TreeStoreState, result: GameResult) {
    const termination = terminationText(result, headers);
    setHeaders({ ...headers, other: { ...headers.other, [TERMINATION_TAG]: termination } });
}

function terminationText(result: GameResult, { white, black }: GameHeaders): string {
    if (result.type === "draw") {
        const how = {
            stalemate: "stalemate",
            insufficientMaterial: "insufficient material",
            threefoldRepetition: "repetition",
            fiftyMoveRule: "50-move rule",
            agreement: "agreement",
        }[result.reason];
        return `Game drawn by ${how}`;
    }
    const how = {
        checkmate: "won by checkmate",
        timeout: "won on time",
        resignation: "won by resignation",
        abandonment: "won - game abandoned",
    }[result.reason];
    return `${result.type === "whiteWins" ? white : black} ${how}`;
}

/** Por pestaña, en qué media jugada acabó la partida que tiene abierta. */
const gameEndsAtom = atom<Record<string, { game: string; ply: number }>>({});

function mainlineLength(root: TreeNode): number {
    let ply = 0;
    for (let node = root.children[0]; node; node = node.children[0]) ply++;
    return ply;
}

/** El final de la partida, solo mientras se ve su última posición. */
export function useEnding(): { ending: Ending; fen: string } | null {
    const store = useContext(TreeStateContext)!;
    const headers = useStore(store, (s) => s.headers);
    const fen = useStore(store, (s) => s.currentNode().fen);
    const length = useStore(store, (s) => mainlineLength(s.root));
    const ply = useStore(store, (s) =>
        s.position.some((child) => child !== 0) ? -1 : s.position.length,
    );
    const tab = useAtomValue(currentTabAtom)?.value ?? "";
    const [ends, setEnds] = useAtom(gameEndsAtom);

    // Al analizar se pueden añadir jugadas detrás de la última: el final no se mueve con ellas.
    const { white, black, date, time, result } = headers;
    const game = [white, black, date, time, headers.fen || INITIAL_FEN, result].join("|");
    const known = ends[tab]?.game === game;
    useEffect(() => {
        if (!known) setEnds((current) => ({ ...current, [tab]: { game, ply: length } }));
    }, [known, game, tab, length, setEnds]);
    const isLast = result !== "*" && ply > 0 && ply === (known ? ends[tab].ply : length);

    const [position] = positionFromFen(fen);
    const onBoard = position && endingOnBoard(position);
    const tagged = headers.other?.[TERMINATION_TAG];
    const { data, isLoading } = useSWRImmutable(
        isLast && !onBoard && !tagged ? ["termination", headers.site, game] : null,
        () => fetchTermination(headers),
        { shouldRetryOnError: false },
    );

    if (onBoard) return { ending: onBoard, fen };
    // Mientras se pregunta no se enseña nada: un final a medias cambiaría delante del usuario.
    if (!isLast || isLoading) return null;
    const ending = endingFromResult(result, tagged ?? data);
    return ending && { ending, fen };
}
