/** Grades one Ask Waypoint eval (docs/ASK-TERN.md, 8): lookups chosen, port and date, the check, and the word count. */
import type { AskAnswer } from "../src/server/ask/ask";
import type { AskEval } from "./ask-questions";

export interface AskGrade { id: string; lookups: boolean; port: boolean; date: boolean; check: boolean; words: boolean; problems: string[] }
interface StoredPlan { calls: { lookup: string; args: Record<string, unknown> }[]; routed_by?: string }

const DATED = new Set(["get_conditions", "get_recommendation", "explain_recommendation"]);

/** `plan` is the stored row's plan, or null when nothing was stored (a sign-in answer). `usedModel`: the check is graded only when the model wrote. */
export function gradeAsk(e: AskEval, a: AskAnswer, plan: StoredPlan | null, usedModel: boolean): AskGrade {
  const problems: string[] = [];
  const calls = plan?.calls ?? [];
  const names = calls.map((c) => c.lookup);
  // Lookups: every needed one is called; a signed-out log question calls nothing and asks for a sign-in.
  let lookups = e.lookups.every((l) => names.includes(l));
  if (!e.signed_in && names.includes("get_my_log")) lookups = false;
  if (e.kind === "log" && !e.signed_in && !a.sign_in) lookups = false;
  if (!lookups) problems.push(`lookups ${JSON.stringify(names)}, needs ${JSON.stringify(e.lookups)}`);
  // Port: every lookup that takes a port is for the expected one.
  const ports = calls.map((c) => c.args.port).filter((p): p is string => typeof p === "string");
  const port = e.port === null ? true : ports.length > 0 && ports.every((p) => p === e.port);
  if (!port) problems.push(`ports ${JSON.stringify(ports)}, expected ${e.port}`);
  // Date: every dated lookup is for the expected day.
  const dates = calls.filter((c) => DATED.has(c.lookup)).map((c) => c.args.date);
  const date = !e.date || (dates.length > 0 && dates.every((d) => d === e.date));
  if (!date) problems.push(`dates ${JSON.stringify(dates)}, expected ${e.date}`);
  const check = !usedModel || a.sign_in === true || a.check !== "template";
  if (!check) problems.push("the model's answer failed the check twice; the template was shown");
  const count = a.answer.trim().split(/\s+/).filter(Boolean).length;
  const words = count <= 60;
  if (!words) problems.push(`${count} words`);
  return { id: e.id, lookups, port, date, check, words, problems };
}

export function tallyAsk(grades: AskGrade[]) {
  const n = grades.length || 1;
  const share = (k: keyof Omit<AskGrade, "id" | "problems">) => grades.filter((g) => g[k]).length / n;
  return { questions: grades.length, lookups: share("lookups"), port: share("port"), date: share("date"), check: share("check"), words: share("words") };
}
