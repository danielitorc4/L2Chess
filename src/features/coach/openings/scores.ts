import { makeUci } from "chessops";
import { parseSan } from "chessops/san";
import { useAtomValue } from "jotai";
import useSWRImmutable from "swr/immutable";
import { commands, type EngineSettings, type ScoreValue } from "@/bindings";
import { positionFromFen } from "@/utils/chessops";
import { unwrap } from "@/utils/unwrap";
import { engineAtom } from "../explain";
import { replayLine } from "../lines";
import { positionKey } from "./stats";

export type ScoredMove = {
    san: string;
    /** Para las blancas, como en el resto de la app. */
    score: ScoreValue;
};

let lastTurn: Promise<unknown> = Promise.resolve();
let wanted = "";

/** Un solo motor a la vez: al pasar deprisa varias jugadas solo se valora la última. */
function inTurn<T>(key: string, work: () => Promise<T>): Promise<T> {
    wanted = key;
    const turn = lastTurn.then(() => {
        if (wanted !== key) throw new Error("No longer on the board");
        return work();
    });
    lastTurn = turn.catch(() => undefined);
    return turn;
}

/** Como `scoreMoves`, pero lo deja si antes de empezar se pide otra posición. */
export function scoreInTurn(engine: EngineSettings, fen: string, sans: string[]) {
    return inTurn(positionKey(fen), () => scoreMoves(engine, fen, sans));
}

async function scoreMoves(
    engine: EngineSettings,
    fen: string,
    sans: string[],
): Promise<ScoredMove[]> {
    const [position] = positionFromFen(fen);
    if (!position || position.isEnd()) return [];
    const moves = sans.flatMap((san) => {
        const move = parseSan(position, san);
        return move ? [makeUci(move)] : [];
    });
    const lines = unwrap(await commands.evaluateMoves(engine, fen, moves));
    const sign = position.turn === "white" ? 1 : -1;
    return lines.flatMap((line) => {
        const first = replayLine(fen, line)[0];
        const { type, value } = line.score;
        // Con un decimal, lo que no llega a media décima se leería «-0.0».
        const shown = type === "cp" && Math.abs(value) < 5 ? 0 : sign * value;
        return first ? [{ san: first.san, score: { type, value: shown } }] : [];
    });
}

/** Valoración de `sans` y de las mejores jugadas del motor, de mejor a peor. Con `sans` nulo, espera. */
export function useMoveScores(fen: string, sans: string[] | null) {
    const engine = useAtomValue(engineAtom);
    const key = [engine?.path, positionKey(fen), sans?.toSorted()].join("|");
    const { data, error, isLoading } = useSWRImmutable<ScoredMove[], Error>(
        engine && sans ? ["opening-scores", key] : null,
        () => inTurn(key, () => scoreMoves(engine!, fen, sans!)),
        { shouldRetryOnError: false },
    );
    return { scores: data, error, isLoading, hasEngine: engine !== undefined };
}
