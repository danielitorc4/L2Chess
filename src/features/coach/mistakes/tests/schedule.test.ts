import { expect, test } from "vitest";
import { formatDay, localDay, nextReview } from "../schedule";

test("a failed exercise comes back the next day", () => {
    expect(nextReview(null, false, "2027-01-01").due).toBe("2027-01-02");
    const known = nextReview(null, true, "2027-01-01");
    expect(nextReview(known.card, false, known.due).due > known.due).toBe(true);
});

test("each success moves the next review further away", () => {
    let review = nextReview(null, true, "2027-01-01");
    let today = "2027-01-01";
    let previous = 0;
    for (let i = 0; i < 5; i++) {
        const days = (Date.parse(review.due) - Date.parse(today)) / 86_400_000;
        expect(days).toBeGreaterThan(previous);
        previous = days;
        today = review.due;
        review = nextReview(review.card, true, today);
    }
});

test("recovers after a failure", () => {
    const failed = nextReview(null, false, "2027-01-01");
    const first = nextReview(failed.card, true, failed.due);
    const second = nextReview(first.card, true, first.due);
    expect(Date.parse(second.due) - Date.parse(first.due)).toBeGreaterThan(86_400_000);
});

test("days are local and readable", () => {
    expect(localDay(new Date(2027, 0, 1, 23, 59))).toBe("2027-01-01");
    expect(formatDay("2027-01-02", "es-ES")).toBe("sábado, 2 de enero");
});
