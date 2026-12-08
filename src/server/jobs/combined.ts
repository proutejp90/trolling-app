/**
 * Combined figures (docs/ACCOUNTS-PRIVACY.md). Each night every figure is rebuilt from scratch
 * from the passes of anglers who said yes to improving the app, so a withdrawal or a deletion
 * carries through with no special handling.
 *
 * What is read: a pass's lure type, its color's pattern, its lure depth, clarity, sky,
 * temperature at the lure, the month it was fished and whether it had a hit. Never read: emails,
 * note text, the time of day, positions or the port. The angler's id is used in memory to count
 * anglers and to check that no one angler supplies too much of a figure, and is never stored.
 */
import { evaluate, type AppStat, type EngineContext, type SetupLureType } from "@recommender/engine";
import type { Queryable } from "../db";
import { loadRuleset, type Ruleset } from "../ruleset";

export const COMBINED_DEPTH_BAND_FT = 20;
export const COMBINED_TEMP_BAND_F = 5;
type Dim = "period" | "depth_band" | "light" | "clarity" | "temp_band";
const DIMS: Dim[] = ["period", "depth_band", "light", "clarity", "temp_band"];
/** Which figures are kept: the broad one, each condition alone, the month with its depth, and all of them together. */
const GROUPINGS: Dim[][] = [[], ["period"], ["period", "depth_band"], DIMS, ["depth_band"], ["light"], ["clarity"], ["temp_band"]];

export interface CombinedPass {
  angler: string; lure_type: SetupLureType; pattern_id: string | null;
  depth_ft: number | null; clarity: string | null; sky: string | null; temp_f: number | null; month: number; hit: boolean;
}
export interface CombinedRow { pattern_id: string; lure_type: SetupLureType; period: string; depth_band: string; light: string; clarity: string; temp_band: string; passes: number; hits: number; anglers: number }
export interface CombineLimits { minAnglers: number; maxShare: number }

const bandOf = (v: number, width: number) => String(Math.floor(v / width) * width);
/** A pass's value for one condition, or null when it is unknown and the pass sits out figures split by it. */
function dimValue(p: CombinedPass, d: Dim): string | null {
  switch (d) {
    case "period": return p.month >= 1 && p.month <= 12 ? String(p.month) : null;
    case "depth_band": return p.depth_ft === null ? null : bandOf(p.depth_ft, COMBINED_DEPTH_BAND_FT);
    case "light": return p.sky === "bright" || p.sky === "overcast" || p.sky === "low_light" ? p.sky : null;
    case "clarity": return p.clarity === "clear" || p.clarity === "stained" || p.clarity === "murky" ? p.clarity : null;
    case "temp_band": return p.temp_f === null ? null : bandOf(p.temp_f, COMBINED_TEMP_BAND_F);
  }
}

/** Every figure the passes support that passes the group-size rule. Pure. */
export function combine(passes: readonly CombinedPass[], limits: CombineLimits): CombinedRow[] {
  const groups = new Map<string, { row: Omit<CombinedRow, "passes" | "hits" | "anglers">; passes: number; hits: number; byAngler: Map<string, number> }>();
  for (const p of passes) {
    if (!p.pattern_id) continue;
    for (const grouping of GROUPINGS) {
      const values: Record<Dim, string> = { period: "any", depth_band: "any", light: "any", clarity: "any", temp_band: "any" };
      let usable = true;
      for (const d of grouping) { const v = dimValue(p, d); if (v === null) { usable = false; break; } values[d] = v; }
      if (!usable) continue;
      const key = [p.pattern_id, p.lure_type, ...DIMS.map((d) => values[d])].join("|");
      let g = groups.get(key);
      if (!g) { g = { row: { pattern_id: p.pattern_id, lure_type: p.lure_type, ...values }, passes: 0, hits: 0, byAngler: new Map() }; groups.set(key, g); }
      g.passes++;
      if (p.hit) g.hits++;
      g.byAngler.set(p.angler, (g.byAngler.get(p.angler) ?? 0) + 1);
    }
  }
  const out: CombinedRow[] = [];
  for (const g of groups.values()) {
    const top = Math.max(...g.byAngler.values());
    // Small groups, and groups one angler dominates, could point at that angler. Neither is kept.
    if (g.byAngler.size < limits.minAnglers || top / g.passes > limits.maxShare + 1e-9) continue;
    out.push({ ...g.row, passes: g.passes, hits: g.hits, anglers: g.byAngler.size });
  }
  return out;
}

export interface AuditRow { rule_code: string; conditions: Record<string, string | number>; expected: string; observed: string; passes: number; anglers: number }

const pct = (hits: number, passes: number) => `${Math.round((hits / passes) * 100)}%`;
const figure = (s: { hits: number; passes: number; anglers: number }) => `${s.hits} hits in ${s.passes} passes (${pct(s.hits, s.passes)}) from ${s.anglers} anglers`;
const TYPE_WORD: Record<SetupLureType, string> = { spoon: "spoons", flasher_fly: "flasher and fly", meat_rig: "meat rigs", plug: "plugs", crankbait: "crankbaits", crawler_harness: "crawler harnesses" };

/**
 * Where the combined figures disagree with a rule. For each lure type, month and depth band with
 * figures, the engine is run as the rules alone would run it there, and two things are looked for:
 * a pattern a rule excludes that app anglers hit at least as often as anything the rules allow, and
 * a pattern a rule ranks first that app anglers hit at under half the rate of one ranked lower.
 * The owner reads these and decides; no rule changes itself. Pure, given the ruleset.
 */
export function auditRules(stats: readonly CombinedRow[], ruleset: Ruleset, patternNames: ReadonlyMap<string, string>): AuditRow[] {
  const out: AuditRow[] = [];
  const places = new Map<string, CombinedRow[]>();
  for (const s of stats) {
    if (s.period === "any" || s.depth_band === "any" || s.light !== "any" || s.clarity !== "any" || s.temp_band !== "any") continue;
    const key = `${s.lure_type}|${s.period}|${s.depth_band}`;
    places.set(key, [...(places.get(key) ?? []), s]);
  }
  const patternOf = new Map<string, string>();
  for (const l of ruleset.catalog.lures) for (const f of l.finishes) if (f.pattern_id) patternOf.set(f.id, f.pattern_id);
  for (const [key, rows] of places) {
    const [type, month, depth] = key.split("|") as [SetupLureType, string, string];
    const date = `2026-${month.padStart(2, "0")}-15`;
    const ctx: EngineContext = { date, shore: "east", temp_source_level: 5, lure_depth_ft: Number(depth) + COMBINED_DEPTH_BAND_FT / 2, lure_types_available: [type] };
    const result = evaluate(ctx, ruleset.rules, ruleset.thresholds, ruleset.catalog);
    if (result.status !== "ok") continue;
    const stat = new Map(rows.map((r) => [r.pattern_id, r]));
    const name = (pattern: string) => patternNames.get(pattern) ?? "a pattern";
    const conditions = { lure_type: type, month: Number(month), depth_band_ft: `${depth} to ${Number(depth) + COMBINED_DEPTH_BAND_FT}` };
    const ranking = result.finish_ranking[type] ?? [];
    const allowed = ranking.map((f) => ({ ...f, pattern: patternOf.get(f.finish_id) })).filter((f) => f.pattern && stat.has(f.pattern));
    const bestAllowed = allowed.map((f) => stat.get(f.pattern!)!).sort((a, b) => b.hits / b.passes - a.hits / a.passes)[0] ?? null;
    const seen = new Set<string>();
    for (const e of result.excluded_finishes) {
      const pattern = patternOf.get(e.finish_id);
      if (!pattern || seen.has(`${e.rule_code}|${pattern}`)) continue;
      const s = stat.get(pattern);
      if (!s || s.hits === 0 || (bestAllowed && s.hits / s.passes < bestAllowed.hits / bestAllowed.passes)) continue;
      seen.add(`${e.rule_code}|${pattern}`);
      out.push({
        rule_code: e.rule_code, conditions, expected: `Rule ${e.rule_code} keeps ${name(pattern)} out of ${TYPE_WORD[type]} here.`,
        observed: `App anglers: ${figure(s)} on ${name(pattern)}.` + (bestAllowed ? ` The best pattern the rules allow, ${name(bestAllowed.pattern_id)}: ${figure(bestAllowed)}.` : " The rules allow no pattern with figures here."),
        passes: s.passes, anglers: s.anglers,
      });
    }
    const first = allowed[0];
    if (first && first.score > 0 && first.rule_codes.length) {
      const s = stat.get(first.pattern!)!;
      const lower = allowed.filter((f) => f.score < first.score).map((f) => stat.get(f.pattern!)!).sort((a, b) => b.hits / b.passes - a.hits / a.passes)[0];
      if (lower && lower.hits > 0 && s.hits / s.passes < (lower.hits / lower.passes) / 2) {
        out.push({
          rule_code: first.rule_codes[0]!, conditions, expected: `Rule ${first.rule_codes[0]} ranks ${name(s.pattern_id)} first for ${TYPE_WORD[type]} here.`,
          observed: `App anglers: ${figure(s)} on ${name(s.pattern_id)}, against ${figure(lower)} on ${name(lower.pattern_id)}, which the rules rank lower.`,
          passes: s.passes + lower.passes, anglers: Math.min(s.anglers, lower.anglers),
        });
      }
    }
  }
  return out;
}

/** The figures as stored: a number from the thresholds table, or the default. */
async function limitsFrom(q: Queryable): Promise<CombineLimits> {
  const rows = (await q.query("select name, value from public.thresholds where name in ('min_anglers_stat', 'max_angler_share')")).rows as { name: string; value: string }[];
  const read = (name: string, fallback: number) => { const v = Number(rows.find((r) => r.name === name)?.value); return Number.isFinite(v) && v > 0 ? v : fallback; };
  return { minAnglers: read("min_anglers_stat", 5), maxShare: read("max_angler_share", 0.4) };
}

/**
 * The combined figures and the lure review queue are Lake Michigan's salmon and trout figures: a pass at a walleye
 * port, or on a walleye lure type, is left out of both (docs/LAKES-WALLEYE-SPEC.md, 11: levels are never mixed).
 */
const NOT_WALLEYE = "t.port_id not in (select id from public.ports where 'walleye' = any(coalesce(target_species, '{}'))) and x.lure_type in ('spoon', 'flasher_fly', 'meat_rig', 'plug')";

/**
 * The nightly rebuild. Reads the yes anglers' passes, works out every figure, and replaces both
 * tables in one call each, so a reader sees the old figures or the new, never a mix.
 */
export async function rebuildCombined(q: Queryable, now: Date, ruleset?: Ruleset) {
  const limits = await limitsFrom(q);
  const { rows } = await q.query(
    `select t.user_id::text as angler, x.lure_type, c.pattern_id::text as pattern_id, x.lure_depth_ft, x.clarity, x.sky, x.lure_temp_f, x.outcome,
            extract(month from x.started_at at time zone 'America/Detroit')::int as month
     from public.passes x join public.trips t on t.id = x.trip_id
     join public.angler_choices a on a.user_id = t.user_id and a.improve_app = 'yes'
     left join public.colorways c on c.id = x.finish_id
     where ${NOT_WALLEYE}`);
  const passes: CombinedPass[] = rows.map((r) => ({
    angler: r.angler as string, lure_type: r.lure_type as SetupLureType, pattern_id: (r.pattern_id as string | null) ?? null,
    depth_ft: r.lure_depth_ft === null ? null : Number(r.lure_depth_ft), clarity: (r.clarity as string | null) ?? null, sky: (r.sky as string | null) ?? null,
    temp_f: r.lure_temp_f === null ? null : Number(r.lure_temp_f), month: Number(r.month), hit: r.outcome !== "no_hit",
  }));
  const stats = combine(passes, limits);
  await q.query("select public.replace_catalog_stats($1::jsonb, $2)", [JSON.stringify(stats), now]);
  const names = new Map(((await q.query("select id::text, canonical_name from public.patterns")).rows as { id: string; canonical_name: string }[]).map((r) => [r.id, r.canonical_name]));
  const audit = auditRules(stats, ruleset ?? await loadRuleset(q), names);
  await q.query("select public.replace_rule_audit($1::jsonb, $2)", [JSON.stringify(audit), now]);
  // The review queue: lures typed by anglers who said yes. Typed words only; no note, time or place is read.
  const typedRows = (await q.query(
    `select t.user_id::text as angler, x.lure_type, x.lure_name_text as name, x.lure_size_text as size, x.lure_color_text as color
     from public.passes x join public.trips t on t.id = x.trip_id
     join public.angler_choices a on a.user_id = t.user_id and a.improve_app = 'yes'
     where x.lure_name_text is not null and ${NOT_WALLEYE}`)).rows as TypedLure[];
  const submissions = gatherSubmissions(typedRows);
  await q.query("select public.replace_catalog_submissions($1::jsonb, $2)", [JSON.stringify(submissions), now]);
  return { passes_read: passes.length, anglers: new Set(passes.map((p) => p.angler)).size, figures: stats.length, audit: audit.length, submissions: submissions.length };
}

/** A lure an angler typed on a pass because the catalog lacked it. The angler id is for counting only. */
export interface TypedLure { angler: string; lure_type: SetupLureType; name: string; size: string | null; color: string | null }
export interface SubmissionRow { key: string; raw_name: string; lure_type: SetupLureType; size_text: string | null; color_text: string | null; times_logged: number; anglers: number }

const fold = (v: string | null) => (v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
/** Where two anglers' words for the same lure meet: case and spacing aside, with the lure type. */
export const submissionKey = (lureType: string, name: string, size: string | null, color: string | null) => [lureType, fold(name), fold(size), fold(color)].join("|");

/** The review queue's rows: one per lure, its most common spelling, how many passes and anglers logged it. Pure. */
export function gatherSubmissions(typed: readonly TypedLure[]): SubmissionRow[] {
  const groups = new Map<string, { lure_type: SetupLureType; spellings: Map<string, number>; sizes: Map<string, number>; colors: Map<string, number>; passes: number; anglers: Set<string> }>();
  const tidy = (v: string | null) => (v ? v.trim().replace(/\s+/g, " ") : null);
  for (const t of typed) {
    if (!fold(t.name)) continue;
    const key = submissionKey(t.lure_type, t.name, t.size, t.color);
    let g = groups.get(key);
    if (!g) { g = { lure_type: t.lure_type, spellings: new Map(), sizes: new Map(), colors: new Map(), passes: 0, anglers: new Set() }; groups.set(key, g); }
    g.passes++; g.anglers.add(t.angler);
    // Each angler's spelling counts once, so one angler logging often does not set the name everyone sees.
    const once = (m: Map<string, number>, v: string | null) => { const w = tidy(v); if (w) m.set(`${t.angler}\u0000${w}`, 1); };
    once(g.spellings, t.name); once(g.sizes, t.size); once(g.colors, t.color);
  }
  const commonest = (m: Map<string, number>) => {
    const counts = new Map<string, number>();
    for (const k of m.keys()) { const w = k.split("\u0000")[1]!; counts.set(w, (counts.get(w) ?? 0) + 1); }
    let best: string | null = null;
    for (const [w, n] of counts) if (best === null || n > counts.get(best)!) best = w;
    return best;
  };
  return [...groups.entries()]
    .map(([key, g]) => ({ key, raw_name: commonest(g.spellings)!, lure_type: g.lure_type, size_text: commonest(g.sizes), color_text: commonest(g.colors), times_logged: g.passes, anglers: g.anglers.size }))
    .sort((a, b) => b.anglers - a.anglers || b.times_logged - a.times_logged || a.raw_name.localeCompare(b.raw_name));
}

/** What a request's figures are chosen by: the trip's month, the setup's depth, and the sky, clarity and temperature it knows. */
export interface StatsFor { month: number; depth_ft: number | null; sky: string | null; clarity: string | null; temp_f: number | null }

/**
 * The combined figures that fit a request: for each pattern and lure type, the narrowest figure
 * whose every split matches these conditions. A figure under the group-size rule is never read,
 * even if one was stored before the rule changed.
 */
export async function appStatsFor(q: Queryable, at: StatsFor): Promise<AppStat[]> {
  const limits = await limitsFrom(q);
  const band = (v: number | null, w: number) => (v === null ? "none" : bandOf(v, w));
  const { rows } = await q.query(
    `select distinct on (pattern_id, lure_type) pattern_id::text as pattern_id, lure_type, hits, passes, anglers
     from public.catalog_stats
     where period in ($1, 'any') and depth_band in ($2, 'any') and light in ($3, 'any') and clarity in ($4, 'any') and temp_band in ($5, 'any') and anglers >= $6
     order by pattern_id, lure_type,
       (period <> 'any')::int + (depth_band <> 'any')::int + (light <> 'any')::int + (clarity <> 'any')::int + (temp_band <> 'any')::int desc, passes desc`,
    [String(at.month), band(at.depth_ft, COMBINED_DEPTH_BAND_FT), at.sky ?? "none", at.clarity ?? "none", band(at.temp_f, COMBINED_TEMP_BAND_F), limits.minAnglers]);
  return rows.map((r) => ({ lure_type: r.lure_type as SetupLureType, pattern_id: r.pattern_id as string, hits: Number(r.hits), passes: Number(r.passes), anglers: Number(r.anglers) }));
}
