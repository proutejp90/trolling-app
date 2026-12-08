/**
 * The walleye Ask eval set (evals/ask-questions-walleye.ts) through the keyword router, with no model: the floor the
 * app falls back to. Lake Erie and Lake Huron are turned on for the length of the test, and Lake Erie's conditions come
 * from the `erie` replay fixture. The real model is
 * graded by `npm run evals:ask`. No test reaches the network.
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ask } from "../src/server/ask/ask";
import { gradeAsk, tallyAsk, type AskGrade } from "../evals/ask-grade";
import { ASK_EVALS_WALLEYE, ASK_NOW_WALLEYE } from "../evals/ask-questions-walleye";
import { refreshConditions } from "../src/server/jobs/refresh";
import { addWalleyeLures, removeMaker } from "./walleye-lures";

const url = process.env.DATABASE_URL;
const MAKER = "Ask Walleye Eval Co.";

describe.skipIf(!url)("Ask Waypoint walleye evals, keyword router", () => {
  let db: pg.Client;
  const user = randomUUID();
  const grades: AskGrade[] = [];
  const answers = new Map<string, string>();
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); });
    await addWalleyeLures(db, MAKER, "Eval");
    // Lake Erie alone while its recorded answers are replayed, then both walleye lakes on beside Lake Michigan.
    await db.query("update public.lakes set active = (id = 'erie'), admin_only = false where id in ('erie', 'huron', 'michigan')");
    await db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations cascade");
    process.env.FIXTURES = "replay:erie";
    try { await refreshConditions(db, new Date(ASK_NOW_WALLEYE)); } finally { delete process.env.FIXTURES; }
    await db.query("update public.lakes set active = true where id in ('erie', 'huron', 'michigan')");
    await db.query("insert into auth.users (id, email) values ($1, 'ask-eval-walleye@example.com')", [user]);
    await db.query("delete from public.ask_queries where device_id like 'device-ask-weval%'");
    for (const e of ASK_EVALS_WALLEYE) {
      const a = await ask({ question: e.question, port: e.on_screen, device_id: `device-ask-weval-${e.id}` }, { db, now: new Date(e.now ?? ASK_NOW_WALLEYE), user: e.signed_in === false ? null : { id: user } });
      const plan = a.id ? (await db.query("select plan from public.ask_queries where id = $1", [a.id])).rows[0].plan : null;
      grades.push(gradeAsk(e, a, plan, false));
      answers.set(e.id, a.answer); if (process.env.SHOW) console.log(e.id, "|", a.answer, "|", a.source_line, "|", (a.cards ?? []).map((c: { kind: string }) => c.kind).join(","));
    }
  }, 120_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.query("delete from public.ask_queries where device_id like 'device-ask-weval%' or user_id = $1", [user]);
    await db.query("delete from auth.users where id = $1", [user]);
    await db.query("update public.lakes set active = false, admin_only = false where id in ('erie', 'huron')");
    await db.query("truncate public.observations, public.forecasts, public.marine_forecasts, public.recommendations cascade");
    // The replay looked up the Lake Erie ports' forecast grid and marine zone; a lake that is off has none.
    await db.query("update public.ports set marine_zone = null, nws = null where lake <> 'michigan'");
    await removeMaker(db, MAKER);
    await db.end();
  });

  it("has the 20 questions the spec lists, across its eight subjects", () => {
    expect(ASK_EVALS_WALLEYE.length).toBeGreaterThanOrEqual(20);
    expect(new Set(ASK_EVALS_WALLEYE.map((e) => e.id)).size).toBe(ASK_EVALS_WALLEYE.length);
    expect([...new Set(ASK_EVALS_WALLEYE.map((e) => e.kind))].sort()).toEqual(["depths", "limits", "lures", "notice", "setup", "why", "working"]);
  });
  it("the keyword router picks the right lookups, port and date for each question", () => {
    expect(grades.filter((g) => !(g.lookups && g.port && g.date)).map((g) => `${g.id}: ${g.problems.join("; ")}`)).toEqual([]);
  });
  it("every answer says what it must, never what it must not, in 60 words", () => {
    expect(grades.filter((g) => !(g.says && g.words)).map((g) => `${g.id}: ${g.problems.join("; ")} — ${answers.get(g.id)}`)).toEqual([]);
    expect(tallyAsk(grades)).toMatchObject({ lookups: 1, port: 1, date: 1, words: 1, says: 1 });
  });
  it("no limits answer holds a number, and no answer states a depth without its label", () => {
    for (const id of ["wr1", "wr2"]) expect(answers.get(id)).not.toMatch(/\d/);
    for (const [id, text] of answers) if (/\d\s*(ft|feet)\b/.test(text)) expect(`${id}: ${text}`).toMatch(/your sonar marks|DNR reports|from your depths|Depth unknown|your log/);
  });
});
