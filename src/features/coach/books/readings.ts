import { useDebouncedCallback } from "@mantine/hooks";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { commands } from "@/bindings";
import type { Reading } from "../contract";

async function loadReadings(): Promise<Reading[]> {
    const result = await commands.readings();
    if (result.status === "error") throw new Error(result.error);
    return result.data;
}

/** Estado y notas de cada libro, por su `id`. */
export function useReadings() {
    const { data, error } = useSWR<Reading[], Error>("coach-readings", loadReadings);
    const readings = useMemo(
        () => new Map(data?.map((reading) => [reading.book, reading])),
        [data],
    );
    return { readings, loaded: data !== undefined, error };
}

/** Lo anotado de un libro. Se ve al momento y se guarda al dejar de escribir. */
export function useReading(book: string) {
    const { data, mutate } = useSWR<Reading[], Error>("coach-readings", loadReadings);
    const [saveError, setSaveError] = useState<string | null>(null);
    const reading = data?.find((candidate) => candidate.book === book) ?? {
        book,
        status: null,
        notes: "",
    };
    const save = useDebouncedCallback(
        async (next: Reading) => {
            const result = await commands.saveReading(next);
            setSaveError(result.status === "error" ? result.error : null);
        },
        { delay: 400, flushOnUnmount: true },
    );
    const update = (changes: Partial<Omit<Reading, "book">>) => {
        const next = { ...reading, ...changes };
        void mutate([...(data ?? []).filter((other) => other.book !== book), next], {
            revalidate: false,
        });
        save(next);
    };
    return { reading, update, saveError };
}
