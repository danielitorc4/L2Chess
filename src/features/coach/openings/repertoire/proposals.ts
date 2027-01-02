import type { Chess } from "chessops";
import { makeSan } from "chessops/san";
import type { EngineSettings, ScoreValue } from "@/bindings";
import { positionFromFen } from "@/utils/chessops";
import { getWinChance, normalizeScore } from "@/utils/score";
import type { OpeningMove } from "../../contract";
import { type ScoredMove, scoreInTurn } from "../scores";
import type { Gap } from "./gaps";
import { type Played, setupAfter } from "./played";

/** Lo que puede perder una propuesta, en puntos: el umbral de una imprecisión. */
const SAME_CHANCE = 5;
/** Con menos partidas de maestros no hay costumbre que seguir. */
const MIN_MASTERS = 20;
/** Jugadas de cada origen que se valoran, por si el motor descarta la primera. */
const CANDIDATES = 4;
/** Con menos partidas, un esquema no es suyo. */
const MIN_SETUP = 3;

export type Reason =
    | { type: "engine" }
    | { type: "masters"; share: number; games: number }
    /** Partidas en las que ya ha tenido ese esquema, y si la jugada es de peón. */
    | { type: "structure"; games: number; pawn: boolean };

export type Proposal = {
    san: string;
    /** Para las blancas, como en el resto de la app. */
    score: ScoreValue;
    reasons: Reason[];
};

/** Hasta tres jugadas: la del motor, la de los maestros y la que más se parece a lo que ya juega. */
export async function propose({
    gap,
    masters,
    played,
    engine,
}: {
    gap: Gap;
    masters: OpeningMove[];
    played: Played;
    engine: EngineSettings;
}): Promise<Proposal[]> {
    const [position] = positionFromFen(gap.fen);
    if (!position) return [];
    const total = masters.reduce((sum, move) => sum + gamesOf(move), 0);
    const byMasters = total < MIN_MASTERS ? [] : masters.slice(0, CANDIDATES);
    const similar = similarMoves(position, played).slice(0, CANDIDATES);
    const candidates = [...new Set([...byMasters, ...similar].map(({ san }) => san))];
    const scored = await scoreInTurn(engine, gap.fen, candidates);
    if (scored.length === 0) return [];

    const sound = soundMoves(scored, position.turn);
    const proposals = new Map<string, Proposal>();
    const add = (san: string, reason: Reason) => {
        const known = proposals.get(san);
        if (known) known.reasons.push(reason);
        else proposals.set(san, { san, score: sound.get(san)!, reasons: [reason] });
    };
    add(scored[0].san, { type: "engine" });
    const master = byMasters.find(({ san }) => sound.has(san));
    if (master) {
        add(master.san, { type: "masters", share: gamesOf(master) / total, games: total });
    }
    const own = similar.find(({ san }) => sound.has(san));
    if (own) add(own.san, { type: "structure", games: own.games, pawn: own.pawn });
    return [...proposals.values()];
}

const gamesOf = ({ white, draws, black }: OpeningMove) => white + draws + black;

/** Las que dejan casi lo mismo que la mejor, que va primero. */
function soundMoves(scored: ScoredMove[], turn: "white" | "black"): Map<string, ScoreValue> {
    const chance = ({ score }: ScoredMove) => getWinChance(normalizeScore(score, turn));
    const best = chance(scored[0]);
    return new Map(
        scored
            .filter((move) => best - chance(move) < SAME_CHANCE)
            .map(({ san, score }) => [san, score]),
    );
}

/** Las jugadas que dejan un esquema que ya ha tenido, de más a menos partidas. */
function similarMoves(position: Chess, { setups }: Played) {
    const sans = [...position.allDests()].flatMap(([from, dests]) =>
        [...dests].map((to) => makeSan(position, { from, to })),
    );
    return sans
        .flatMap((san) => {
            const setup = setupAfter(position, san);
            const games = (setup && setups.get(setup)) || 0;
            return games >= MIN_SETUP ? [{ san, games, pawn: /^[a-h]/.test(san) }] : [];
        })
        .sort((a, b) => b.games - a.games);
}
