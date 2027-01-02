// Servicio de Cloudflare que recibe los textos marcados como dudosos. Cualquiera puede
// enviar; solo lee quien tiene READ_TOKEN, que se guarda como secreto en Cloudflare.

const MAX_BYTES = 16_384;
const PAGE = 500;

const text = (max) => (value) => typeof value === "string" && value.length <= max;
const nullable = (check) => (value) => value === null || check(value);
const oneOf =
  (...values) =>
  (value) =>
    values.includes(value);

/** Los campos de `Report` en `src/features/coach/reports/reports.ts`. Lo demás se descarta. */
const FIELDS = {
  id: (value) => typeof value === "string" && /^[\da-f-]{36}$/.test(value),
  kind: oneOf("explanation", "idea", "card"),
  fen: text(100),
  move: nullable(text(5)),
  language: oneOf("es", "en"),
  text: text(4000),
  comment: text(1000),
  appVersion: text(40),
  level: nullable(text(20)),
  grade: nullable(text(20)),
  lines: nullable(Array.isArray),
};

function parseReport(body) {
  if (body.length > MAX_BYTES) return null;
  let input;
  try {
    input = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof input !== "object" || input === null) return null;
  const valid = Object.entries(FIELDS).every(([name, check]) => check(input[name]));
  return valid ? Object.fromEntries(Object.keys(FIELDS).map((name) => [name, input[name]])) : null;
}

/** La app envía desde su propio origen. Sin credenciales, no hay nada que proteger con CORS. */
const reply = (status, body = null) =>
  new Response(body, { status, headers: { "Access-Control-Allow-Origin": "*" } });

async function save(request, env) {
  const key = request.headers.get("CF-Connecting-IP") ?? "";
  const { success } = await env.LIMITER.limit({ key });
  if (!success) return reply(429);
  if (Number(request.headers.get("Content-Length")) > MAX_BYTES) return reply(413);
  const report = parseReport(await request.text());
  if (!report) return reply(400);
  // La app repite el envío si no le llega la respuesta: el mismo id no se guarda dos veces.
  await env.REPORTS.prepare("INSERT OR IGNORE INTO report (id, received_at, body) VALUES (?, ?, ?)")
    .bind(report.id, new Date().toISOString(), JSON.stringify(report))
    .run();
  return reply(204);
}

/** Los recibidos después de `since`, del más antiguo al más nuevo, de 500 en 500. */
async function list(request, env) {
  const token = request.headers.get("Authorization");
  if (!env.READ_TOKEN || token !== `Bearer ${env.READ_TOKEN}`) return reply(401);
  const since = new URL(request.url).searchParams.get("since") ?? "";
  const { results } = await env.REPORTS.prepare(
    "SELECT received_at, body FROM report WHERE received_at > ? ORDER BY received_at LIMIT ?",
  )
    .bind(since, PAGE)
    .all();
  return Response.json(
    results.map(({ received_at, body }) => ({ receivedAt: received_at, ...JSON.parse(body) })),
  );
}

export default {
  async fetch(request, env) {
    if (request.method === "POST") return save(request, env);
    if (request.method === "GET") return list(request, env);
    return reply(405);
  },
};
