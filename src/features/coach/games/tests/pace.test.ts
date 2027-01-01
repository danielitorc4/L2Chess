import { expect, test } from "vitest";
import type { NormalizedGame } from "@/bindings";
import type { Source } from "../library";
import { PACE_WEIGHT, paceOf } from "../pace";

const pace = (source: Source, time_control: string | null) =>
    paceOf({ source, game: { time_control } as NormalizedGame });

test("each site classifies its own games, and games without a clock have their place", () => {
    expect(pace("chesscom", "60")).toBe("bullet");
    expect(pace("chesscom", "300+5")).toBe("blitz");
    expect(pace("lichess", "300+5")).toBe("rapid");
    expect(pace("lichess", "15+0")).toBe("bullet");
    expect(pace("chesscom", "1/86400")).toBe("correspondence");
    expect(pace("pgn", "40/7200:3600")).toBe("unknown");
    expect(pace("pgn", null)).toBe("unknown");
});

test("games of 10 minutes or more count in full on both sites; faster ones, less", () => {
    for (const source of ["chesscom", "lichess"] as const) {
        const weight = (control: string) => PACE_WEIGHT[pace(source, control)];
        expect(weight("600")).toBe(1);
        expect(weight("1800+0")).toBe(1);
        expect(weight("180+2")).toBeLessThan(1);
        expect(weight("60")).toBeLessThan(weight("180+2"));
    }
});
