import useSWR from "swr";
import { commands } from "@/bindings";
import { unwrap } from "@/utils/unwrap";
import { useImportedGames } from "../games";
import { type TrendGame, trendGame } from "./trends";

/** Las partidas analizadas de la lista, resumidas. Las jugadas con ayuda no cuentan. */
export function useTrendGames(): {
    games: TrendGame[] | undefined;
    error: Error | undefined;
} {
    const { games: imported, isLoading, reviewsError } = useImportedGames();
    const reviewed = imported.flatMap((game) =>
        game.review.type === "reviewed" && !game.review.summary.assisted
            ? [{ game, version: `${game.key}@${game.review.summary.reviewedAt}` }]
            : [],
    );
    const { data, error } = useSWR(
        isLoading ? null : ["coach-trends", ...reviewed.map(({ version }) => version)],
        async () => {
            const games: TrendGame[] = [];
            // De una en una: cada análisis trae todas sus líneas y aquí solo se guarda el resumen.
            for (const { game } of reviewed) {
                const review = unwrap(await commands.getGameReview(game.key));
                // Entre cuentas de dos perfiles, el análisis es solo de uno de los bandos.
                if (!review || (game.player && review.player !== game.player)) continue;
                games.push(trendGame(game, review));
            }
            return games;
        },
        // La clave lleva la versión de cada análisis: lo ya leído no caduca.
        // Con la cola en marcha cambia cada minuto: mientras tanto sigue a la vista lo anterior.
        { keepPreviousData: true, revalidateOnFocus: false, revalidateIfStale: false },
    );
    return { games: data, error: reviewsError ?? error };
}
