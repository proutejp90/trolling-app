/**
 * The Ask Waypoint eval set (evals/ask-questions.ts) through the keyword router, with no model: the floor the app falls
 * back to when the model is slow or missing. The real model is graded by `npm run evals:ask`. No test reaches the network.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ask } from "../src/server/ask/ask";
import { refreshConditions } from "../src/server/jobs/refresh";
import { gradeAsk, tallyAsk, type AskGrade } from "../evals/ask-grade";
import { ASK_EVALS, ASK_NOW } from "../evals/ask-questions";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("Ask Waypoint evals, keyword router", () => {
  let db: pg.Client;
  const now = new Date(ASK_NOW);
  const user = randomUUID();
  const grades: AskGrade[] = [];
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); });
    process.env.FIXTURES = "replay:autumn";
    await db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations cascade");
    await refreshConditions(db, now);
    delete process.env.FIXTURES;
    // Nothing stored at this clock is reused: the other Ask tests ask some of the same questions at the same hour.
    await db.query("delete from public.ask_queries where created_at = $1 or device_id like 'device-ask-eval%'", [now.toISOString()]);
    await db.query("insert into auth.users (id, email) values ($1, 'ask-eval@example.com')", [user]);
    for (const e of ASK_EVALS) {
      const a = await ask({ question: e.question, port: e.on_screen, device_id: `device-ask-eval-${e.id}` }, { db, now, user: e.signed_in ? { id: user } : null });
      const plan = a.id ? (await db.query("select plan from public.ask_queries where id = $1", [a.id])).rows[0].plan : null;
      grades.push(gradeAsk(e, a, plan, false));
    }
  }, 120_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.query("delete from public.ask_queries where device_id like 'device-ask-eval%' or user_id = $1", [user]);
    await db.query("delete from auth.users where id = $1", [user]);
    await db.end();
  });

  it("has at least 40 questions across the seven types", () => {
    expect(ASK_EVALS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(ASK_EVALS.map((e) => e.kind)).size).toBe(7);
  });
  it("every answer is under 60 words, and a signed-out log question never runs the log", () => {
    expect(grades.filter((g) => !g.words).map((g) => `${g.id}: ${g.problems.join("; ")}`)).toEqual([]);
    expect(grades.find((g) => g.id === "l6")).toMatchObject({ lookups: true });
  });
  it("the keyword router picks the right lookups, port and date for each question", () => {
    expect(grades.filter((g) => !(g.lookups && g.port && g.date)).map((g) => `${g.id}: ${g.problems.join("; ")}`)).toEqual([]);
    expect(tallyAsk(grades)).toMatchObject({ lookups: 1, port: 1, date: 1, words: 1 });
  });
});
