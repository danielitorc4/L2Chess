// @vitest-environment node
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, test } from "vitest";
import worker from "../worker.js";

const report = {
  id: "3f0c8a52-6a5b-4f0e-9f0e-0c8f5b1d2a77",
  kind: "explanation",
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  move: "e2e4",
  language: "es",
  text: "Ocupa el centro.",
  comment: "También abre la dama",
  appVersion: "1.0.40",
  level: "intermediate",
  grade: "best",
  lines: [],
};

let env;
let allowed;

/** Lo que el servicio usa de D1, sobre SQLite. */
function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("reports/migrations/0001_report.sql", "utf8"));
  return {
    prepare: (sql) => ({
      bind: (...values) => ({
        run: async () => db.prepare(sql).run(...values),
        all: async () => ({ results: db.prepare(sql).all(...values) }),
      }),
    }),
  };
}

beforeEach(() => {
  allowed = true;
  env = {
    REPORTS: database(),
    LIMITER: { limit: async () => ({ success: allowed }) },
    READ_TOKEN: "secret",
  };
});

const send = (body) =>
  worker.fetch(
    new Request("https://reports.test", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    env,
  );

const read = (token, query = "") =>
  worker.fetch(
    new Request(`https://reports.test/${query}`, { headers: { Authorization: `Bearer ${token}` } }),
    env,
  );

test("keeps each report once, and only the known fields", async () => {
  expect((await send({ ...report, account: "someone" })).status).toBe(204);
  expect((await send(report)).status).toBe(204);

  const saved = await (await read("secret")).json();
  expect(saved).toEqual([{ ...report, receivedAt: expect.any(String) }]);
  expect(await (await read("secret", `?since=${saved[0].receivedAt}`)).json()).toEqual([]);
});

test("rejects what the app would never send", async () => {
  for (const body of [
    "not json",
    "null",
    { ...report, kind: "other" },
    { ...report, comment: "a".repeat(1001) },
    { ...report, lines: ["a".repeat(20_000)] },
  ]) {
    expect((await send(body)).status).toBe(400);
  }
  allowed = false;
  expect((await send(report)).status).toBe(429);
  expect(await (await read("secret")).json()).toEqual([]);
});

test("only the owner can read", async () => {
  expect((await read("wrong")).status).toBe(401);
  env.READ_TOKEN = undefined;
  expect((await read("undefined")).status).toBe(401);
});
