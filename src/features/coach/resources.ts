import { atomWithStorage } from "jotai/utils";

/** Núcleos para los que están pensados los tiempos de búsqueda: los de `engine.rs`. */
const BASE_THREADS = 4;

/** Núcleos que usa Stockfish al analizar partidas, en Explicar y en los ejercicios. */
export const threadsAtom = atomWithStorage(
    "coach-threads",
    Math.min(BASE_THREADS, navigator.hardwareConcurrency),
    undefined,
    { getOnInit: true },
);

export const MEMORY_OPTIONS = [64, 128, 256, 512, 1024];
export const memoryAtom = atomWithStorage("coach-memory", 256, undefined, { getOnInit: true });

/**
 * Lo que tarda un análisis con esos núcleos, comparado con `BASE_THREADS`. El
 * trabajo es el mismo: con la mitad de núcleos, el doble de tiempo.
 */
export const timeFactor = (threads: number) => BASE_THREADS / threads;
