import { useAtomValue } from "jotai";
import useSWR from "swr";
import { commands } from "@/bindings";
import { gameWeight, type ImportedGame, useImportStatus } from "../games";
import { activeProfileAtom, playerNames } from "../profiles";
import { localDay } from "./schedule";

/** Los ejercicios que tocan hoy al perfil en uso, antes los de las partidas que más pesan. */
export function useStudyQueue(games: ImportedGame[], isLoading: boolean) {
    // Cada partida que termina de analizarse puede traer ejercicios.
    const { waiting } = useImportStatus();
    const players = playerNames(useAtomValue(activeProfileAtom)?.sessions ?? []);
    return useSWR(
        isLoading ? null : ["coach-study", waiting, games.length, ...players],
        async () => {
            const queue = await commands.studyQueue(localDay(new Date()), {
                games: Object.fromEntries(
                    games.map((game) => [game.key, gameWeight(game.game.time_control)]),
                ),
                other: gameWeight(null),
                players,
            });
            if (queue.status === "error") throw new Error(queue.error);
            return queue.data;
        },
        { keepPreviousData: true },
    );
}
