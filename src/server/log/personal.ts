import type { EngineResult, PersonalPass } from "@recommender/engine";
import type { Explanation } from "../agent/schema";

interface Queryable { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }> }

/** How many days either side of the trip date count as "within one month". */
export const PERSONAL_WINDOW_DAYS = 31;
const MILES = `3958.8 * 2 * asin(sqrt(power(sin(radians(near.lat - home.lat) / 2), 2) + cos(radians(home.lat)) * cos(radians(near.lat)) * power(sin(radians(near.lon - home.lon) / 2), 2)))`;
/**
 * The passes the personal results stage reads: this angler's, at the port or a neighbour of it,
 * within a month either side of the trip's date in any year, since a season repeats. The same
 * rule is the WHERE clause of the progress count on My data, so the two agree.
 */
export const PERSONAL_SELECTION = `t.user_id = $1 and ${MILES} <= $3
  and least(abs(extract(doy from x.started_at at time zone 'America/Detroit') - extract(doy from $2::date)),
            366 - abs(extract(doy from x.started_at at time zone 'America/Detroit') - extract(doy from $2::date))) <= ${PERSONAL_WINDOW_DAYS}`;

/** The angler's passes for one port and trip date. Every statement names the angler's id: nothing of anyone else's can come back. */
export async function personalPasses(q: Queryable, userId: string, portId: string, tripDate: string, neighborMiles: number): Promise<PersonalPass[]> {
  const { rows } = await q.query(
    `select x.lure_type, x.lure_id, x.finish_id, x.lure_depth_ft, x.speed_mph, x.outcome, extract(epoch from (x.ended_at - x.started_at)) / 3600.0 as hours
     from public.passes x join public.trips t on t.id = x.trip_id join public.ports near on near.id = t.port_id join public.ports home on home.id = $4
     where ${PERSONAL_SELECTION}`, [userId, tripDate, neighborMiles, portId]);
  return rows.map((r) => ({
    lure_type: r.lure_type as PersonalPass["lure_type"], lure_id: (r.lure_id as string | null) ?? null, finish_id: (r.finish_id as string | null) ?? null,
    depth_ft: r.lure_depth_ft === null ? null : Number(r.lure_depth_ft), speed_mph: r.speed_mph === null ? null : Number(r.speed_mph),
    hours: Math.max(0, Number(r.hours)), hit: r.outcome !== "no_hit",
  }));
}

/** Keeps what the log and a rule disagree on, for the owner to review. Failing to keep it never fails the recommendation. */
export async function recordConflicts(q: Queryable, userId: string, portId: string, engine: EngineResult): Promise<void> {
  for (const c of engine.personal?.conflicts ?? []) {
    if (!/^[0-9a-f-]{36}$/i.test(c.finish_id)) continue; // the bundled catalog has no rows to point at
    try {
      await q.query(
        `insert into public.rule_conflicts (rule_code, finish_id, finish_name, user_id, port_id, hits, passes) values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (rule_code, finish_id, user_id, port_id) do update set hits = excluded.hits, passes = excluded.passes, finish_name = excluded.finish_name, last_seen_at = now()`,
        [c.rule_code, c.finish_id, c.name, userId, portId, c.hits, c.passes]);
    } catch (err) { console.error("a rule conflict was not recorded", err); }
  }
}

/** True when the angler's log changed the spread, so the result is theirs alone and is never shared from the cache. */
export const personalChanged = (engine: EngineResult) => engine.personal?.status === "applied" || Boolean(engine.personal?.speed);

/**
 * Adds the Your log reasons to an explanation. They are written by the engine, with its counts,
 * and attached here in code: the language model never sees the angler's log and never words these.
 */
export function withPersonal(explanation: Explanation, engine: EngineResult): Explanation {
  const p = engine.personal;
  if (!p || (!p.reason && !p.speed_reason) || !explanation.groups.length) return explanation;
  const target = explanation.groups.find((g) => g.lure_type === p.best?.lure_type) ?? explanation.groups[0]!;
  const first = explanation.groups.find((g) => g.lure_type === engine.setups[0]?.lure_type) ?? explanation.groups[0]!;
  const add = (group: typeof target, text: string | null) => (text && !group.reasons.some((r) => r.text === text) ? [...group.reasons, { text, rule_codes: [], tags: ["your_log" as const] }] : group.reasons);
  return {
    ...explanation,
    groups: explanation.groups.map((g) => {
      let reasons = g.reasons;
      if (g === target) reasons = add({ ...g, reasons }, p.reason);
      if (g === first) reasons = add({ ...g, reasons }, p.speed_reason);
      return reasons === g.reasons ? g : { ...g, reasons };
    }),
  };
}
