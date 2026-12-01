/**
 * The facts a trip recap is written from (docs/VOICE-AND-RECAP.md, part 2, "Input"). Every count, rate and time is
 * worked out here; the model sees this object and nothing else, and every number in what it writes must be in it.
 * The angler's notes are carried separately, as their own words: they may be repeated, and they never set a number.
 */
import type { Queryable } from "../db";
import { lureName } from "../ruleset";

export interface RecapGroup {
  /** "lure:<label>", "line:<name>", "depth:60", "speed:2.4": what the model cites in facts_used. */
  key: string; kind: "lure" | "line" | "depth" | "speed"; label: string;
  minutes: number; passes: number; hits: number; hits_per_hour: number;
}
export interface RecapFacts {
  port: string; date: string;
  hours: number; passes: number; hits: number; landed: number; lost: number;
  landed_by_species: { species: string; landed: number }[];
  first_hit: string | null; last_hit: string | null;
  best_hour: { label: string; hits: number } | null;
  groups: RecapGroup[];
  /** Keys of the groups that got hit, most hits first. */
  worked: string[];
  /** Keys of the groups that ran at least min_minutes with no hit. */
  did_not: string[];
  min_minutes: number;
  /** The water at the start, from the cache. Wind and sky are left out: the recap never comments on weather. */
  conditions: { water_temp_f: number | null } | null;
  probes: { readings: number; break_ft: number | null };
  /** The recommendation open at the start, when the trip ran one: its lure types and depth, which of them were run, and the rules it fired. */
  plan: { lure_types: string[]; depth_ft: { min: number; max: number } | null; run: string[]; not_run: string[]; rule_codes: string[] } | null;
  earlier_at_port: { trips: number; passes: number; hits: number };
}

export interface PassFact {
  line_name: string | null; lure_label: string; lure_type: string; lure_depth_ft: number | null; speed_mph: number | null;
  started_at: string; ended_at: string; outcome: string; hit_at: string | null; species: string | null; recommendation_id: string | null;
  snapshot: Record<string, unknown> | null;
}
export interface PlanFact { lure_types: string[]; depth_ft: { min: number; max: number } | null; rule_codes: string[] }

const TYPE: Record<string, string> = { spoon: "spoon", plug: "plug", flasher_fly: "flasher and fly", meat_rig: "meat rig" };
const r1 = (n: number) => Math.round(n * 10) / 10;
const clock = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
const hourLabel = (iso: string, timeZone: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", timeZone });
const dayOf = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

/** The facts, from the trip's rows. Pure: no database, no clock. */
export function recapFacts(input: {
  port: string; timeZone: string; started_at: string; ended_at: string; passes: PassFact[];
  probes: { break_depth_ft: number | null }[]; plan: PlanFact | null; earlier: { trips: number; passes: number; hits: number }; min_minutes: number;
}): RecapFacts {
  const tz = input.timeZone;
  const minutesOf = (p: PassFact) => Math.max(0, (Date.parse(p.ended_at) - Date.parse(p.started_at)) / 60_000);
  const isHit = (p: PassFact) => p.outcome !== "no_hit";
  const hits = input.passes.filter(isHit);
  const landed = input.passes.filter((p) => p.outcome === "landed");

  const bucket = new Map<string, RecapGroup>();
  const add = (key: string, kind: RecapGroup["kind"], label: string, p: PassFact) => {
    const g = bucket.get(key) ?? { key, kind, label, minutes: 0, passes: 0, hits: 0, hits_per_hour: 0 };
    g.minutes += minutesOf(p); g.passes += 1; g.hits += isHit(p) ? 1 : 0;
    bucket.set(key, g);
  };
  for (const p of input.passes) {
    add(`lure:${p.lure_label}`, "lure", p.lure_label, p);
    if (p.line_name) add(`line:${p.line_name}`, "line", p.line_name, p);
    if (p.lure_depth_ft !== null) { const b = Math.floor(p.lure_depth_ft / 20) * 20; add(`depth:${b}`, "depth", `${b} to ${b + 20} ft`, p); }
    if (p.speed_mph !== null) { const b = Math.floor(p.speed_mph * 5 + 1e-9) / 5; add(`speed:${b.toFixed(1)}`, "speed", `${b.toFixed(1)} to ${(b + 0.2).toFixed(1)} mph`, p); }
  }
  const groups = [...bucket.values()].map((g) => ({ ...g, minutes: Math.round(g.minutes), hits_per_hour: g.minutes > 0 ? r1(g.hits / (g.minutes / 60)) : 0 }));

  const hitTimes = hits.map((p) => p.hit_at ?? p.ended_at).sort();
  const byHour = new Map<string, number>();
  for (const t of hitTimes) byHour.set(hourLabel(t, tz), (byHour.get(hourLabel(t, tz)) ?? 0) + 1);
  const best = [...byHour.entries()].sort((a, b) => b[1] - a[1])[0];

  const species = new Map<string, number>();
  for (const p of landed) if (p.species) species.set(p.species, (species.get(p.species) ?? 0) + 1);

  // Conditions: the first pass that carries the cache's readings.
  const snap = input.passes.map((p) => p.snapshot).find((s) => s && typeof s.water_temp_surface_f === "number") ?? null;
  const num = (v: unknown) => (typeof v === "number" ? r1(v) : null);

  const run = new Set(input.passes.map((p) => TYPE[p.lure_type] ?? p.lure_type));
  const plan = input.plan ? {
    lure_types: input.plan.lure_types.map((t) => TYPE[t] ?? t),
    depth_ft: input.plan.depth_ft,
    run: input.plan.lure_types.map((t) => TYPE[t] ?? t).filter((t) => run.has(t)),
    not_run: input.plan.lure_types.map((t) => TYPE[t] ?? t).filter((t) => !run.has(t)),
    rule_codes: [...new Set(input.plan.rule_codes)].sort(),
  } : null;
  const breaks = input.probes.map((p) => p.break_depth_ft).filter((b): b is number => b !== null);

  return {
    port: input.port, date: dayOf(input.started_at, tz),
    hours: r1((Date.parse(input.ended_at) - Date.parse(input.started_at)) / 3_600_000),
    passes: input.passes.length, hits: hits.length, landed: landed.length, lost: input.passes.filter((p) => p.outcome === "lost").length,
    landed_by_species: [...species.entries()].map(([s, n]) => ({ species: s, landed: n })).sort((a, b) => b.landed - a.landed),
    first_hit: hitTimes[0] ? clock(hitTimes[0], tz) : null, last_hit: hitTimes.length ? clock(hitTimes.at(-1)!, tz) : null,
    best_hour: best ? { label: best[0], hits: best[1] } : null,
    groups,
    worked: groups.filter((g) => g.hits > 0).sort((a, b) => b.hits - a.hits || b.hits_per_hour - a.hits_per_hour).map((g) => g.key),
    did_not: groups.filter((g) => g.hits === 0 && g.minutes >= input.min_minutes).sort((a, b) => b.minutes - a.minutes).map((g) => g.key),
    min_minutes: input.min_minutes,
    conditions: snap ? { water_temp_f: num(snap.water_temp_surface_f) } : null,
    probes: { readings: input.probes.length, break_ft: breaks.length ? breaks.at(-1)! : null },
    plan, earlier_at_port: input.earlier,
  };
}

/** Reads one of the angler's trips and builds its facts, with its notes kept apart. Null when it isn't theirs or hasn't ended. */
export async function loadRecapFacts(q: Queryable, userId: string, tripId: string): Promise<{ facts: RecapFacts; notes: string[] } | null> {
  const trip = (await q.query(
    `select t.id, t.started_at, t.ended_at, t.port_id, p.name as port, coalesce(p.time_zone, 'America/Detroit') as tz
     from public.trips t join public.ports p on p.id = t.port_id where t.id = $1 and t.user_id = $2`, [tripId, userId])).rows[0];
  if (!trip?.ended_at) return null;
  const passes = (await q.query(
    `select x.line_name, x.lure_type, x.lure_depth_ft, x.speed_mph, x.started_at, x.ended_at, x.outcome, x.hit_at, x.species, x.recommendation_id, x.conditions_snapshot,
            x.lure_name_text, c.maker_color_name as finish, k.name as maker, m.name as model, s.size_label, m.is_generic,
            (select count(*) from public.model_sizes y where y.model_id = m.id and y.active)::int as sizes
     from public.passes x left join public.model_sizes s on s.id = x.lure_id left join public.models m on m.id = s.model_id left join public.makers k on k.id = m.maker_id
     left join public.colorways c on c.id = x.finish_id
     where x.trip_id = $1 order by x.started_at`, [tripId])).rows;
  const label = (r: Record<string, unknown>) => {
    const lure = r.model ? lureName({ maker: r.maker as string, model: r.model as string, size_label: r.size_label as string, is_generic: Boolean(r.is_generic), sizes: Number(r.sizes) }) : (r.lure_name_text as string | null) ?? (TYPE[r.lure_type as string] ?? (r.lure_type as string));
    return [r.finish as string | null, lure].filter(Boolean).join(" ");
  };
  const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const iso = (v: unknown) => new Date(v as string).toISOString();
  const facts: PassFact[] = passes.map((r) => ({
    line_name: r.line_name, lure_label: label(r), lure_type: r.lure_type, lure_depth_ft: n(r.lure_depth_ft), speed_mph: n(r.speed_mph),
    started_at: iso(r.started_at), ended_at: iso(r.ended_at), outcome: r.outcome, hit_at: r.hit_at ? iso(r.hit_at) : null, species: r.species, recommendation_id: r.recommendation_id,
    snapshot: r.conditions_snapshot && Object.keys(r.conditions_snapshot).length ? r.conditions_snapshot : null,
  }));
  // The recommendation open at the start: the first one a pass on this trip was set from.
  const recId = facts.find((p) => p.recommendation_id)?.recommendation_id ?? null;
  let plan: PlanFact | null = null;
  if (recId) {
    const rec = (await q.query("select engine_output from public.recommendations where id = $1", [recId])).rows[0];
    const out = rec?.engine_output as { setups?: { lure_type: string; depth_ft?: { min: number; max: number } }[]; fired?: { code: string }[] } | undefined;
    if (out?.setups?.length) {
      const depths = out.setups.flatMap((s) => (s.depth_ft ? [s.depth_ft.min, s.depth_ft.max] : []));
      plan = { lure_types: [...new Set(out.setups.map((s) => s.lure_type))], depth_ft: depths.length ? { min: Math.min(...depths), max: Math.max(...depths) } : null, rule_codes: (out.fired ?? []).map((f) => f.code) };
    }
  }
  const probes = (await q.query("select break_depth_ft from public.probe_readings where trip_id = $1 order by taken_at", [tripId])).rows.map((r) => ({ break_depth_ft: n(r.break_depth_ft) }));
  const earlier = (await q.query(
    `select count(distinct t.id)::int as trips, count(x.id)::int as passes, count(x.id) filter (where x.outcome <> 'no_hit')::int as hits
     from public.trips t left join public.passes x on x.trip_id = t.id
     where t.user_id = $1 and t.port_id = $2 and t.started_at < $3`, [userId, trip.port_id, trip.started_at])).rows[0];
  const min = Number((await q.query("select value from public.thresholds where name = 'recap_min_minutes'")).rows[0]?.value ?? 45);
  const notes = (await q.query("select body from public.notes where user_id = $1 and subject_type = 'trip' and subject_id = $2 order by created_at", [userId, tripId])).rows.map((r) => r.body as string);
  return {
    facts: recapFacts({ port: trip.port, timeZone: trip.tz, started_at: iso(trip.started_at), ended_at: iso(trip.ended_at), passes: facts, probes, plan, earlier: { trips: earlier.trips, passes: earlier.passes, hits: earlier.hits }, min_minutes: min }),
    notes,
  };
}
