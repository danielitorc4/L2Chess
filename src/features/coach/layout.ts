import { useAtom, useAtomValue } from "jotai";
import { atomWithStorage } from "jotai/utils";
import type { MosaicNode } from "react-mosaic-component";
import { currentGameStateAtom, isCompactLayoutAtom } from "@/state/atoms";
import { getTabFile, type Tab } from "@/utils/tabs";

export type ViewId = "left" | "explain" | "topRight" | "bottomRight";
export type CoachMode = "simple" | "expert";

export const coachModeAtom = atomWithStorage<CoachMode>("coach-mode", "simple");

type LayoutName = "simple" | "full" | "setup" | "compact" | "compactSetup";

const column = (first: MosaicNode<ViewId>, second: MosaicNode<ViewId>): MosaicNode<ViewId> => ({
    direction: "column",
    first,
    second,
});

const row = (
    first: MosaicNode<ViewId>,
    second: MosaicNode<ViewId>,
    splitPercentage: number,
): MosaicNode<ViewId> => ({ direction: "row", first, second, splitPercentage });

// El tablero y Explicar ocupan el mismo sitio en «simple» y en «full»: el modo
// experto añade paneles, pero no mueve nada.
const DEFAULT_LAYOUTS: Record<LayoutName, MosaicNode<ViewId>> = {
    simple: row("left", row("explain", "bottomRight", 56), 47),
    full: row("left", row("explain", column("topRight", "bottomRight"), 56), 47),
    setup: row("left", column("topRight", "bottomRight"), 50),
    compact: column("left", row("explain", "topRight", 50)),
    compactSetup: column("left", "topRight"),
};

const layoutsAtom = atomWithStorage<Partial<Record<LayoutName, MosaicNode<ViewId>>>>(
    "coach-board-layouts",
    {},
);

/** El análisis, las bases y las anotaciones son del modo experto; un repertorio los necesita. */
export function showsTools(tab: Tab, mode: CoachMode, isCompact: boolean): boolean {
    return (
        isCompact ||
        mode === "expert" ||
        tab.type !== "analysis" ||
        getTabFile(tab)?.metadata.type === "repertoire"
    );
}

function layoutName(tools: boolean, settingUp: boolean, isCompact: boolean): LayoutName {
    if (isCompact) return settingUp ? "compactSetup" : "compact";
    if (settingUp) return "setup";
    return tools ? "full" : "simple";
}

export function useBoardLayout(tab: Tab) {
    const mode = useAtomValue(coachModeAtom);
    const isCompact = useAtomValue(isCompactLayoutAtom);
    const gameState = useAtomValue(currentGameStateAtom);
    const [layouts, setLayouts] = useAtom(layoutsAtom);
    const settingUp = tab.type === "play" && gameState === "settingUp";
    const name = layoutName(showsTools(tab, mode, isCompact), settingUp, isCompact);
    return {
        value: layouts[name] ?? DEFAULT_LAYOUTS[name],
        onChange: (node: MosaicNode<ViewId> | null) =>
            setLayouts((current) => ({ ...current, [name]: node ?? undefined })),
    };
}
