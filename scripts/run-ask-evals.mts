/**
 * Ask Waypoint evals (docs/ASK-TERN.md, 8): the 42 questions in evals/ask-questions.ts through the real model, on the
 * autumn replay fixtures, graded on the lookups chosen, the port and date, the check, and the word count.
 *
 *   DATABASE_URL=... ANTHROPIC_API_KEY=... npm run evals:ask
 *
 * Calls the Anthropic API and costs money: two or three requests a question. Needs a local database (it refills the
 * conditions cache from the fixtures, as the tests do). Results go to evals/results/<ask prompt version>.json.
 * Exits non-zero when a bar is missed.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import pg from "pg";
import { gradeAsk, tallyAsk, type AskGrade } from "../evals/ask-grade";
import { ASK_EVALS, ASK_NOW } from "../evals/ask-questions";
import { agentConfigured, agentModel } from "../src/server/agent/client";
import { ask } from "../src/server/ask/ask";
import { callAskAnswer, callAskRoute } from "../src/server/ask/model";
import { ASK_PROMPT_VERSION } from "../src/server/ask/prompt";
import { refreshConditions } from "../src/server/jobs/refresh";

if (!agentConfigured()) { console.error("ANTHROPIC_API_KEY is not set. These evals call the real model."); process.exit(2); }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is not set. These evals read the conditions cache filled from the replay fixtures."); process.exit(2); }

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const now = new Date(ASK_NOW);
process.env.FIXTURES = "replay:autumn";
await refreshConditions(db, now);
delete process.env.FIXTURES;
const user = randomUUID();
await db.query("delete from public.ask_queries where created_at = $1", [now.toISOString()]);
await db.query("insert into auth.users (id, email) values ($1, 'ask-eval-run@example.com')", [user]);

const grades: AskGrade[] = [];
const rows: Record<string, unknown>[] = [];
try {
  for (const e of ASK_EVALS) {
    const t0 = Date.now();
    const a = await ask({ question: e.question, port: e.on_screen, device_id: `device-ask-eval-run-${e.id}` },
      { db, now, user: e.signed_in ? { id: user } : null, route: callAskRoute, write: callAskAnswer, model: agentModel(), timeoutMs: 30_000 });
    const row = a.id ? (await db.query("select plan, check_problems from public.ask_queries where id = $1", [a.id])).rows[0] : null;
    const g = gradeAsk(e, a, row?.plan ?? null, !a.fast && !a.sign_in);
    grades.push(g);
    rows.push({ id: e.id, question: e.question, plan: row?.plan ?? null, answer: a.answer, check: a.check, check_problems: row?.check_problems ?? [], latency_ms: Date.now() - t0, grade: g });
    console.log(`${e.id}: ${g.problems.length ? `MISS ${g.problems.join("; ")}` : "ok"} (${a.check}, ${Date.now() - t0} ms)`);
  }
} finally {
  await db.query("delete from public.ask_queries where created_at = $1 or user_id = $2", [now.toISOString(), user]);
  await db.query("delete from auth.users where id = $1", [user]);
  await db.end();
}

const t = tallyAsk(grades);
const bars = [
  { name: "Correct lookups chosen", value: t.lookups, bar: 0.9 },
  { name: "Correct port", value: t.port, bar: 0.95 },
  { name: "Correct date", value: t.date, bar: 0.95 },
  { name: "The model's answer passes the check (first try or retry)", value: t.check, bar: 0.95 },
  { name: "Answer under 60 words", value: t.words, bar: 1 },
];
const latencies = rows.map((r) => r.latency_ms as number).sort((a, b) => a - b);
const summary = { prompt_version: ASK_PROMPT_VERSION, model: agentModel(), ran_at: new Date().toISOString(), questions: t.questions, p95_latency_ms: latencies[Math.floor(latencies.length * 0.95)] ?? null, bars };
mkdirSync("evals/results", { recursive: true });
writeFileSync(`evals/results/${ASK_PROMPT_VERSION}.json`, JSON.stringify({ summary, rows }, null, 1));
console.log("\n" + bars.map((b) => `${b.value >= b.bar ? "PASS" : "FAIL"}  ${(b.value * 100).toFixed(0)}% (bar ${(b.bar * 100).toFixed(0)}%)  ${b.name}`).join("\n"));
console.log(`p95 latency ${summary.p95_latency_ms} ms. Results: evals/results/${ASK_PROMPT_VERSION}.json`);
if (bars.some((b) => b.value < b.bar)) process.exitCode = 1;
