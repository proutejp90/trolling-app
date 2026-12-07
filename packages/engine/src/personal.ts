import type { EngineResult, PersonalOutcome, PersonalPass, Range, Setup, SetupLureType } from "./types";

/** The bands the angler's passes are gathered into: 10 ft of depth, 0.2 mph of speed. The log's own summary uses the same. */
export const DEPTH_BAND_FT = 10;
export const SPEED_BAND_MPH = 0.2;

const TYPE_WORD: Record<SetupLureType, string> = { spoon: "spoons", flasher_fly: "flasher and fly", meat_rig: "meat rigs", plug: "plugs", crankbait: "crankbaits", crawler_harness: "crawler harnesses" };
const TYPE_NAME: Record<SetupLureType, string> = { spoon: "Spoon", flasher_fly: "Flasher and fly", meat_rig: "Meat rig", plug: "Plug", crankbait: "Crankbait", crawler_harness: "Crawler harness" };
const round2 = (v: number) => Math.round(v * 100) / 100;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const counts = (o: { hits: number; passes: number }) => `${plural(o.hits, "hit")} in ${plural(o.passes, "pass", "passes")}`;
/** The lower edge of a value's band, worked in hundredths so 2.4 mph is in the 2.4 band. */
const band = (v: number, width: number) => (Math.floor(Math.round(v * 100) / Math.round(width * 100)) * Math.round(width * 100)) / 100;

interface Tally { hits: number; passes: number; hours: number }
const tally = (rows: PersonalPass[]): Tally => ({ hits: rows.filter((p) => p.hit).length, passes: rows.length, hours: rows.reduce((s, p) => s + Math.max(0, p.hours), 0) });
const rate = (t: Tally) => (t.hours > 0 ? t.hits / t.hours : 0);

/**
 * The personal results stage. It runs last and only re-orders what the rules already allow:
 * it moves the angler's best option to rank 1 when their own log beats the rules' first choice,
 * and narrows the spread speed to their best speed band when that band lies inside the rules'
 * range. It never brings back a finish or lure type a rule left out, and never sets a depth or
 * speed outside the rules' ranges. `passes` are the angler's own, already chosen by place and
 * time of year; this stage keeps the ones in the setup's depth band.
 */
export function applyPersonal(result: EngineResult, passes: readonly PersonalPass[], limits: { minPersonal: number; minOption: number }): void {
  if (result.status !== "ok" || !result.depth_ft || !result.setups.length) return;
  // The same depth band as the setup: the 10 ft bands the setup's depth range touches.
  const lo = Math.floor(result.depth_ft.min / DEPTH_BAND_FT) * DEPTH_BAND_FT, hi = Math.max(lo + DEPTH_BAND_FT, Math.ceil(result.depth_ft.max / DEPTH_BAND_FT) * DEPTH_BAND_FT);
  const set = passes.filter((p) => p.depth_ft !== null && p.depth_ft >= lo && p.depth_ft < hi);
  const out: PersonalOutcome = { status: "too_few", passes: set.length, needed: Math.max(0, limits.minPersonal - set.length), best: null, first: null, speed: null, conflicts: [], reason: null, speed_reason: null };
  result.personal = out;
  if (set.length < limits.minPersonal) return;
  out.status = "kept";

  // A finish a rule excluded stays excluded. When the log has hits on it, that is said, with the counts, and listed for the owner.
  for (const e of result.excluded_finishes) {
    const t = tally(set.filter((p) => p.finish_id === e.finish_id));
    if (t.passes < limits.minOption || t.hits === 0) continue;
    out.conflicts.push({ finish_id: e.finish_id, name: e.name, rule_code: e.rule_code, hits: t.hits, passes: t.passes });
    result.notes.push(`Your log has ${counts(t)} on ${e.name}. Rule ${e.rule_code} keeps it out at this depth, so it is not in the spread.`);
  }

  // Options the rules allow: a finish in a lure type's ranking, or failing any logged finish, a lure type in the spread.
  const first = result.setups[0]!;
  const types = [...new Set(result.setups.map((s) => s.lure_type))];
  const allowed = new Map<string, { type: SetupLureType; name: string }>();
  for (const type of types) for (const f of result.finish_ranking[type] ?? []) allowed.set(f.finish_id, { type, name: f.name });
  const byFinish = [...allowed.entries()].map(([finish_id, a]) => ({ level: "finish" as const, lure_type: a.type, finish_id, name: a.name, ...tally(set.filter((p) => p.finish_id === finish_id && p.lure_type === a.type)) }));
  const byType = types.map((type) => ({ level: "lure_type" as const, lure_type: type, finish_id: null, name: TYPE_NAME[type], ...tally(set.filter((p) => p.lure_type === type)) }));
  const best = (options: (Tally & { level: "finish" | "lure_type"; lure_type: SetupLureType; finish_id: string | null; name: string })[]) =>
    options.filter((o) => o.passes >= limits.minOption).sort((a, b) => rate(b) - rate(a) || b.hits - a.hits || b.passes - a.passes)[0] ?? null;
  const pick = best(byFinish) ?? best(byType);
  if (pick) {
    const rival = pick.level === "finish" ? byFinish.find((o) => o.finish_id === first.finish_id) : byType.find((o) => o.lure_type === first.lure_type);
    const rivalName = pick.level === "finish" ? first.finish_name : TYPE_NAME[first.lure_type];
    const isFirst = pick.level === "finish" ? pick.finish_id === first.finish_id : pick.lure_type === first.lure_type;
    out.best = { level: pick.level, lure_type: pick.lure_type, finish_id: pick.finish_id, name: pick.name, hits: pick.hits, passes: pick.passes, hours: round2(pick.hours), rate: round2(rate(pick)) };
    out.first = { name: rivalName, hits: rival?.hits ?? 0, passes: rival?.passes ?? 0, hours: round2(rival?.hours ?? 0), rate: round2(rival ? rate(rival) : 0) };
    const what = (o: { level: string; lure_type: SetupLureType; name: string }) => (o.level === "finish" ? o.name : TYPE_WORD[o.lure_type]);
    if (isFirst) {
      out.reason = `Your log agrees with the rules' first choice: ${counts(pick)} on ${what(pick)}.`;
    } else if (pick.hits > 0 && rate(pick) > (rival ? rate(rival) : 0)) {
      out.status = "applied";
      promote(result, pick);
      out.reason = `Your log: ${counts(pick)} on ${what(pick)} at this depth, here, around this time of year. `
        + (rival && rival.passes ? `The rules' first choice, ${pick.level === "finish" ? rivalName : TYPE_WORD[first.lure_type]}, has ${counts(rival)}.` : `You have not logged the rules' first choice, ${pick.level === "finish" ? rivalName : TYPE_WORD[first.lure_type]}.`);
    }
  }

  // Speed: the angler's best 0.2 mph band, when the whole band lies inside the rules' spread speed.
  const from = result.spread_speed_mph;
  if (from) {
    const bands = new Map<number, PersonalPass[]>();
    for (const p of set) if (p.speed_mph !== null) { const b = band(p.speed_mph, SPEED_BAND_MPH); bands.set(b, [...(bands.get(b) ?? []), p]); }
    const top = [...bands.entries()].map(([b, rows]) => ({ b, ...tally(rows) })).filter((x) => x.passes >= limits.minOption && x.hits > 0).sort((a, b) => rate(b) - rate(a) || b.hits - a.hits)[0];
    if (top) {
      const narrowed: Range = { min: round2(top.b), max: round2(top.b + SPEED_BAND_MPH) };
      if (narrowed.min >= from.min - 1e-9 && narrowed.max <= from.max + 1e-9 && (narrowed.min > from.min || narrowed.max < from.max)) {
        out.speed = { band: narrowed, from: { ...from }, hits: top.hits, passes: top.passes };
        out.speed_reason = `Your log: ${counts(top)} at ${narrowed.min.toFixed(1)} to ${narrowed.max.toFixed(1)} mph, so the spread speed is narrowed to it. The rules allow ${from.min.toFixed(1)} to ${from.max.toFixed(1)} mph.`;
        result.spread_speed_mph = narrowed;
        // Each setup keeps its own range where that already sits inside the narrowed spread; otherwise it takes the part of it that does.
        for (const s of result.setups) {
          const min = Math.max(s.speed_mph.min, narrowed.min), max = Math.min(s.speed_mph.max, narrowed.max);
          if (min <= max) s.speed_mph = { min: round2(min), max: round2(max) };
        }
      }
    }
  }
}

/** Moves the chosen option to rank 1. Each lure type keeps its lines; only the order, and the order of finishes within a type, changes. */
function promote(result: EngineResult, pick: { level: "finish" | "lure_type"; lure_type: SetupLureType; finish_id: string | null }): void {
  const mine = result.setups.filter((s) => s.lure_type === pick.lure_type), rest = result.setups.filter((s) => s.lure_type !== pick.lure_type);
  let ordered: Setup[] = mine;
  if (pick.level === "finish" && pick.finish_id) {
    const ranking = result.finish_ranking[pick.lure_type] ?? [];
    const chosen = ranking.find((f) => f.finish_id === pick.finish_id)!;
    result.finish_ranking[pick.lure_type] = [chosen, ...ranking.filter((f) => f.finish_id !== pick.finish_id)];
    const had = mine.find((s) => s.finish_id === pick.finish_id);
    if (had) ordered = [had, ...mine.filter((s) => s !== had)];
    else {
      // The finish was not on a line yet: it takes the type's first line, and the finishes that were there move down one, the last giving way.
      const finishes = [{ finish_id: chosen.finish_id, finish_name: chosen.name, rule_codes: chosen.rule_codes }, ...mine.map((s) => ({ finish_id: s.finish_id, finish_name: s.finish_name, rule_codes: null as string[] | null }))];
      ordered = mine.map((s, i) => ({ ...s, finish_id: finishes[i]!.finish_id, finish_name: finishes[i]!.finish_name, breaks_rule: i === 0 ? null : s.breaks_rule }));
    }
  }
  result.setups = [...ordered, ...rest].map((s, i) => ({ ...s, rank: i + 1 }));
}
