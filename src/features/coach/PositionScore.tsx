import equal from "fast-deep-equal";
import { useContext, useEffect } from "react";
import { useStore } from "zustand";
import { events } from "@/bindings";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { type EngineSettings, getBestMoves, type LocalEngine } from "@/utils/engines";
import { useThrottledEffect } from "@/utils/misc";

/** Basta para la barra y no compite mucho rato con la búsqueda de la amenaza. */
const SEARCH_MS = 2000;

/** La búsqueda es corta y de una línea: no necesita otra tabla como la del análisis. */
const SKIPPED_OPTIONS = ["MultiPV", "Hash"];

/**
 * Valora la posición mientras el motor del usuario calcula la amenaza, que parte
 * del turno contrario y no sirve para la barra. Usa un proceso aparte.
 */
export function PositionScore({
  engine,
  settings,
  tab,
  fen,
  moves,
}: {
  engine: LocalEngine;
  settings: EngineSettings;
  tab: string;
  fen: string;
  moves: string[];
}) {
  const store = useContext(TreeStateContext)!;
  const setScore = useStore(store, (s) => s.setScore);
  const id = `${engine.id}-position`;

  useEffect(() => {
    const unlisten = events.bestMovesPayload.listen(({ payload }) => {
      if (
        payload.engine === id &&
        payload.tab === tab &&
        payload.fen === fen &&
        equal(payload.moves, moves) &&
        payload.bestLines.length > 0
      ) {
        setScore(payload.bestLines[0].score);
      }
    });
    return () => {
      unlisten.then((stop) => stop());
    };
  }, [id, tab, fen, JSON.stringify(moves), setScore]);

  useThrottledEffect(
    () => {
      const extraOptions = settings
        .filter(({ name }) => !SKIPPED_OPTIONS.includes(name))
        .map(({ name, value }) => ({ name, value: value?.toString() || "" }));
      getBestMoves(
        { ...engine, id },
        tab,
        { t: "Time", c: SEARCH_MS },
        {
          fen,
          moves,
          extraOptions,
        },
      );
    },
    50,
    [id, engine.path, tab, fen, JSON.stringify(moves), JSON.stringify(settings)],
  );

  return null;
}
