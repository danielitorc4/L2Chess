import { expect, test } from "vitest";
import type { NormalizedGame } from "@/bindings";
import type { Source } from "../library";
import { gameWeight, paceOf, reviewInterest } from "../pace";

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

test("the weight grows up to ten minutes, and correspondence counts half", () => {
    const controls = [
        "30",
        "60",
        "120+1",
        "180",
        "180+2",
        "300",
        "600",
        "600+5",
        "1800",
        "5400+30",
    ];
    const weights = controls.map(gameWeight);
    expect(weights).toEqual(weights.toSorted((a, b) => a - b));
    const short = weights.filter((weight) => weight < 1);
    expect(new Set(short).size).toBe(short.length);
    expect(gameWeight("600")).toBe(1);
    expect(gameWeight("60")).toBeCloseTo(0.13);
    expect(gameWeight("180")).toBeCloseTo(0.36);
    for (const control of ["900+10", "1800", "5400+30"]) expect(gameWeight(control)).toBe(1);
    for (const control of ["1/86400", "1/172800", "-"]) expect(gameWeight(control)).toBe(0.5);
    // Baja sin saltos.
    expect(gameWeight("11000")).toBeGreaterThan(0.99);
    expect(gameWeight("1/80000")).toBeLessThan(0.51);
    // El incremento cuenta: 3+2 dura como 4 minutos y 20 segundos.
    expect(gameWeight("180+2")).toBe(gameWeight("260"));
    expect(gameWeight("40/7200:3600")).toBe(gameWeight("7200"));
});

test("an unknown time control has a middling weight", () => {
    for (const control of [null, undefined, "", "?", "0", "*60", "0/60"]) {
        expect(gameWeight(control), String(control)).toBe(0.5);
    }
});

test("a long game goes first for review, unless it is much older", () => {
    const interest = (time_control: string, date: string | null) =>
        reviewInterest({ time_control, date, time: "10:00:00" } as NormalizedGame);
    const recent = interest("600", "2026.12.31");
    expect(interest("1800", "2026.12.31")).toBe(recent);
    expect(interest("180", "2026.12.31")).toBeLessThan(interest("600", "2026.12.01"));
    expect(interest("180", "2026.12.31")).toBeGreaterThan(interest("600", "2025.12.31"));
    expect(interest("60", "2026.12.31")).toBeLessThan(interest("600", "2026.06.01"));
    expect(interest("600", "2026.12.30")).toBeLessThan(recent);
    expect(interest("1800", null)).toBeLessThan(interest("60", "2020.01.01"));
});
