import type { TFunction } from "i18next";
import { expect, test } from "vitest";
import { formatClock, formatDuration, formatTimeControl, outcomeFor } from "../format";

const t = ((key: string, { count }: { count: number }) => `${key} ${count}`) as TFunction;
const timeControl = (control: string | null) => formatTimeControl(control, t);

test("reads the result from the player's side", () => {
    expect(outcomeFor("1-0", "white")).toBe("win");
    expect(outcomeFor("1-0", "black")).toBe("loss");
    expect(outcomeFor("0-1", "black")).toBe("win");
    expect(outcomeFor("1/2-1/2", "black")).toBe("draw");
    expect(outcomeFor("*", "white")).toBe("unfinished");
});

test("writes time controls in minutes", () => {
    expect(timeControl("600+5")).toBe("10+5");
    expect(timeControl("600")).toBe("10+0");
    expect(timeControl("30+0")).toBe("0.5+0");
    expect(timeControl("1/86400")).toBe("Coach.Games.DaysPerMove 1");
    expect(timeControl("1/259200")).toBe("Coach.Games.DaysPerMove 3");
    expect(timeControl("40/7200:3600")).toBe("40/7200:3600");
    expect(timeControl("-")).toBeNull();
    expect(timeControl(null)).toBeNull();
});

test("writes clocks", () => {
    expect(formatClock(75.4)).toBe("1:15");
    expect(formatClock(5)).toBe("0:05");
    expect(formatClock(3661)).toBe("1:01:01");
});

test("rounds the waiting time to minutes", () => {
    expect([20, 90, 3600, 7500].map(formatDuration)).toEqual([
        "< 1 min",
        "2 min",
        "1 h",
        "2 h 5 min",
    ]);
});
