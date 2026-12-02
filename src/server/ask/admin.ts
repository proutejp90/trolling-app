/**
 * The admin Ask tab (docs/ASK-TERN.md, 7): questions per day, the share answered by the fast path, check failures,
 * thumbs-down answers with their lookups, and the most common questions that found no data.
 */
import type { Queryable } from "../db";

export interface AskOverview {
  days: { day: string; questions: number; fast: number; template: number; down: number }[];
  fast_share: number | null;
  failures: { id: string; question: string; problems: string[]; created_at: string }[];
  thumbs_down: { id: string; question: string; answer: string; lookups: string[]; created_at: string }[];
  no_data: { question: string; port: string | null; times: number; missing: string[] }[];
  /** How the model's plans fared, by outcome ("ok", "error", "all_dropped"...), with the newest problem of each. */
  routes: { status: string; times: number; example: string | null }[];
}

export async function askOverview(q: Queryable, now: Date): Promise<AskOverview> {
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const [days, failures, down, noData, routes] = await Promise.all([
    q.query(`select to_char(created_at at time zone 'America/Detroit', 'YYYY-MM-DD') as day, count(*)::int as questions, count(*) filter (where fast_path)::int as fast,
               count(*) filter (where check_status = 'template' and not fast_path)::int as template, count(*) filter (where feedback = 'down')::int as down
             from public.ask_queries where created_at >= $1 group by 1 order by 1 desc`, [since]),
    q.query(`select id, question, check_problems, created_at from public.ask_queries where created_at >= $1 and cardinality(check_problems) > 0 order by created_at desc limit 50`, [since]),
    q.query(`select id, question, answer, lookups_used, created_at from public.ask_queries where created_at >= $1 and feedback = 'down' order by created_at desc limit 50`, [since]),
    q.query(`select a.normalized as question, p.name as port, count(*)::int as times, (array_agg(array_to_json(a.missing) order by a.created_at desc))[1] as missing
             from public.ask_queries a left join public.ports p on p.id = a.port_id where a.created_at >= $1 and cardinality(a.missing) > 0
             group by a.normalized, p.name order by times desc, question limit 30`, [since]),
    q.query(`select plan->'route'->>'status' as status, count(*)::int as times,
               (array_agg(coalesce(plan->'route'->>'error', plan->'route'->'dropped'->0->>'problem') order by created_at desc) filter (where coalesce(plan->'route'->>'error', plan->'route'->'dropped'->0->>'problem') is not null))[1] as example
             from public.ask_queries where created_at >= $1 and plan ? 'route' group by 1 order by times desc`, [since]),
  ]);
  const total = days.rows.reduce((s, d) => s + d.questions, 0), fast = days.rows.reduce((s, d) => s + d.fast, 0);
  return {
    days: days.rows, fast_share: total ? Math.round((fast / total) * 100) / 100 : null,
    failures: failures.rows.map((r) => ({ id: r.id, question: r.question, problems: r.check_problems, created_at: new Date(r.created_at).toISOString() })),
    thumbs_down: down.rows.map((r) => ({ id: r.id, question: r.question, answer: r.answer, lookups: r.lookups_used, created_at: new Date(r.created_at).toISOString() })),
    no_data: noData.rows.map((r) => ({ question: r.question, port: r.port, times: r.times, missing: r.missing ?? [] })),
    routes: routes.rows.map((r) => ({ status: r.status, times: r.times, example: r.example ?? null })),
  };
}
