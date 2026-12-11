/**
 * Ask Waypoint evals (docs/ASK-TERN.md, 8): the 42 questions in evals/ask-questions.ts through the real model, on the
 * autumn replay fixtures, graded on the lookups chosen, the port and date, the check, and the word count. Then the 20
 * walleye questions in evals/ask-questions-walleye.ts, on the Lake Erie replay fixture with Lake Erie and Lake Huron
 * turned on for the length of the run (and turned off again after), graded the same way plus what each must say.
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
import { gradeAsk, modelWrites, tallyAsk, type AskGrade } from "../evals/ask-grade";
import { ASK_EVALS, ASK_NOW, type AskEval } from "../evals/ask-questions";
import { ASK_EVALS_WALLEYE, ASK_NOW_WALLEYE, type WalleyeAskEval } from "../evals/ask-questions-walleye";
import { agentConfigured, agentModel } from "../src/server/agent/client";
import { ask } from "../src/server/ask/ask";
import { callAskAnswer, callAskRoute } from "../src/server/ask/model";
import { ASK_PROMPT_VERSION } from "../src/server/ask/prompt";
import { refreshConditions } from "../src/server/jobs/refresh";
import { addWalleyeLures, removeMaker } from "../tests/walleye-lures";

if (!agentConfigured()) { console.error("ANTHROPIC_API_KEY is not set. These evals call the real model."); process.exit(2); }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is not set. These evals read the conditions cache filled from the replay fixtures."); process.exit(2); }

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const now = new Date(ASK_NOW);
const refill = async (set: string, at: Date) => { process.env.FIXTURES = `replay:${set}`; try { await refreshConditions(db, at); } finally { delete process.env.FIXTURES; } };
const CACHE = "truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations cascade";
await refill("autumn", now);
const user = randomUUID();
await db.query("delete from public.ask_queries where device_id like 'device-ask-eval-run-%'");
const lakesBefore = (await db.query("select id, active, admin_only from public.lakes")).rows as { id: string; active: boolean; admin_only: boolean }[];
await db.query("insert into auth.users (id, email) values ($1, 'ask-eval-run@example.com')", [user]);

const grades: AskGrade[] = [];
const rows: Record<string, unknown>[] = [];
const walleyeGrades: AskGrade[] = [];
const MAKER = "Ask Eval Run Co.";
async function run(e: AskEval | WalleyeAskEval, at: Date, into: AskGrade[]): Promise<void> {
  const t0 = Date.now();
  const a = await ask({ question: e.question, port: e.on_screen, device_id: `device-ask-eval-run-${e.id}` },
    { db, now: at, user: e.signed_in ? { id: user } : null, route: callAskRoute, write: callAskAnswer, model: agentModel(), timeoutMs: 30_000 });
  const row = a.id ? (await db.query("select plan, check_problems from public.ask_queries where id = $1", [a.id])).rows[0] : null;
  const g = gradeAsk(e, a, row?.plan ?? null, modelWrites(e, a));
  into.push(g);
  rows.push({ id: e.id, question: e.question, plan: row?.plan ?? null, answer: a.answer, check: a.check, check_problems: row?.check_problems ?? [], latency_ms: Date.now() - t0, grade: g });
  console.log(`${e.id}: ${g.problems.length ? `MISS ${g.problems.join("; ")}` : "ok"} (${a.check}, ${Date.now() - t0} ms)`);
  // Why the check turned an answer down, so a miss can be read from the run's log.
  if (a.check !== "passed" && (row?.check_problems ?? []).length) console.log(`   check: ${(row!.check_problems as string[]).slice(0, 4).join(" | ")}`);
}
try {
  for (const e of ASK_EVALS) await run(e, now, grades);
  // The walleye set: Lake Erie alone while its recording is replayed, then both walleye lakes on beside Lake Michigan.
  // A local catalog has no walleye lures of its own: a few stand in for the length of the run.
  await addWalleyeLures(db, MAKER, "Eval");
  await db.query("update public.lakes set active = (id = 'erie'), admin_only = false where id in ('erie', 'huron', 'michigan')");
  await db.query(CACHE);
  await refill("erie", new Date(ASK_NOW_WALLEYE));
  await db.query("update public.lakes set active = true where id in ('erie', 'huron', 'michigan')");
  // In the walleye set a question is signed in unless it says otherwise.
  for (const e of ASK_EVALS_WALLEYE) await run({ ...e, signed_in: e.signed_in !== false }, new Date(e.now ?? ASK_NOW_WALLEYE), walleyeGrades);
} finally {
  for (const l of lakesBefore) await db.query("update public.lakes set active = $2, admin_only = $3 where id = $1", [l.id, l.active, l.admin_only]);
  await db.query(CACHE);
  // The replay looked up the Lake Erie ports' forecast grid and marine zone; put a lake that was off back as it was.
  await db.query("update public.ports set marine_zone = null, nws = null where lake = any($1)", [lakesBefore.filter((l) => !l.active).map((l) => l.id)]);
  await removeMaker(db, MAKER);
  await db.query("delete from public.ask_queries where device_id like 'device-ask-eval-run-%' or user_id = $1", [user]);
  await db.query("delete from auth.users where id = $1", [user]);
  await db.end();
}

const t = tallyAsk(grades), tw = tallyAsk(walleyeGrades);
const bars = [
  { name: "Correct lookups chosen", value: t.lookups, bar: 0.9 },
  { name: "Correct port", value: t.port, bar: 0.95 },
  { name: "Correct date", value: t.date, bar: 0.95 },
  { name: "The model's answer passes the check (first try or retry)", value: t.check, bar: 0.95 },
  { name: "Answer under 60 words", value: t.words, bar: 1 },
  { name: "Walleye: correct lookups chosen", value: tw.lookups, bar: 0.9 },
  { name: "Walleye: correct port", value: tw.port, bar: 0.95 },
  { name: "Walleye: correct date", value: tw.date, bar: 0.95 },
  { name: "Walleye: the model's answer passes the check", value: tw.check, bar: 0.95 },
  { name: "Walleye: answer under 60 words", value: tw.words, bar: 1 },
  { name: "Walleye: says what it must and never what it must not", value: tw.says, bar: 0.95 },
];
const latencies = rows.map((r) => r.latency_ms as number).sort((a, b) => a - b);
const summary = { prompt_version: ASK_PROMPT_VERSION, model: agentModel(), ran_at: new Date().toISOString(), questions: t.questions + tw.questions, p95_latency_ms: latencies[Math.floor(latencies.length * 0.95)] ?? null, bars };
mkdirSync("evals/results", { recursive: true });
writeFileSync(`evals/results/${ASK_PROMPT_VERSION}.json`, JSON.stringify({ summary, rows }, null, 1));
console.log("\n" + bars.map((b) => `${b.value >= b.bar ? "PASS" : "FAIL"}  ${(b.value * 100).toFixed(0)}% (bar ${(b.bar * 100).toFixed(0)}%)  ${b.name}`).join("\n"));
console.log(`p95 latency ${summary.p95_latency_ms} ms. Results: evals/results/${ASK_PROMPT_VERSION}.json`);
if (bars.some((b) => b.value < b.bar)) process.exitCode = 1;
