import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { createTab } from "@/utils/tabs";
import type { Side } from "./contract";
import { gamePgn, type ImportedGame } from "./games";
import { tabReviewsAtom } from "./review";

/** Abre una partida en el tablero, en la posición que deja la media jugada `ply`. */
export function useOpenGame() {
    const navigate = useNavigate();
    const setTabs = useSetAtom(tabsAtom);
    const setActiveTab = useSetAtom(activeTabAtom);
    const setTabReviews = useSetAtom(tabReviewsAtom);

    return async (imported: ImportedGame, orientation: Side, ply?: number) => {
        const { game, key } = imported;
        const id = await createTab({
            tab: { name: `${game.white} - ${game.black}`, type: "analysis" },
            setTabs,
            setActiveTab,
            pgn: gamePgn(imported),
            headers: { ...game, orientation },
            position: ply === undefined ? [] : Array(ply + 1).fill(0),
        });
        setTabReviews((current) => ({ ...current, [id]: key }));
        navigate({ to: "/" });
    };
}
