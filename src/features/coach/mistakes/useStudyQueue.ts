import useSWR from "swr";
import { commands } from "@/bindings";
import { gameWeight, type ImportedGame, useImportStatus } from "../games";
import { localDay } from "./schedule";

/** Los ejercicios que tocan hoy, antes los de las partidas que más pesan. */
export function useStudyQueue(games: ImportedGame[], isLoading: boolean) {
    // Cada partida que termina de analizarse puede traer ejercicios.
    const { waiting } = useImportStatus();
    return useSWR(
        isLoading ? null : ["coach-study", waiting, games.length],
        async () => {
            const queue = await commands.studyQueue(localDay(new Date()), {
                games: Object.fromEntries(
                    games.map((game) => [game.key, gameWeight(game.game.time_control)]),
                ),
                other: gameWeight(null),
            });
            if (queue.status === "error") throw new Error(queue.error);
            return queue.data;
        },
        { keepPreviousData: true },
    );
}
