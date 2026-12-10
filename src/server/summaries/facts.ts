/**
 * The facts a summary is written from (docs/AI-SUMMARIES.md, 1.3 and 1.4). Built here, in code, from what
 * the app has already stored; the model sees nothing else. No forecast and no weather alert is ever part
 * of them: those are shown straight from stored data, never put in AI words. Only the fact that an alert is in force
 * is passed, as a flag, so the words don't call the water calm under a red advisory row.
 */
import type { Tag, Threshold } from "@recommender/engine";
import { scopedThresholds, type ThresholdScopeRow } from "@/lib/threshold-scope";
import { clarityName } from "@/lib/clarity";
import { basinName } from "@/lib/port-fallback";
import { REASONS } from "@/lib/reasons";
import { isSteep } from "@/lib/wave-chop";
import { profileBreak } from "@/lib/water-column";
import type { Queryable } from "../db";
import type { Recommendation } from "../recommend";
import { LURE_WORDS } from "../reports/use";

export interface BriefFacts {
  port: string; date: string;
  day_kind: string;
  /** Home has no setup yet, so no rule to cite; the setup screen does. */
  place: "home" | "setup";
  /** The newest reading's time, and its age in whole hours. Over 6 hours, the brief must say the readings are old. */
  readings_at: string | null; reading_age_hours: number | null; readings_old: boolean;
  surface: { temp_f: number; source: "measured" | "modeled"; change_24h_f: number | null; change_7d_f: number | null } | null;
  break: { min_ft: number; max_ft: number; temp_f: number | null; source_level: number | "1m"; modeled: boolean } | null;
  /** Measured wind at the station now, as the direction it blows from. */
  wind_now: { from: string; speed_mph: number } | null;
  /** The direction most of the wind record came from, and for how many of its hours. */
  wind_run: { from: string; hours: number; of_hours: number } | null;
  /** Measured wave height at the nearest station reporting one. */
  waves_ft: number | null;
  sky: string | null; clarity: string | null;
  /** Cold water pushed toward shore, from the lake model or the wind rule. */
  upwelling: boolean | null;
  season: { cold: boolean; mode: string | null; targets: string[]; rules: string };
  /** A weather alert is in force for the port today. Its words are never passed; the alert row shows it. */
  alert_in_force?: boolean;
  /** The first setup's rules, each with the sentence it says and its evidence. Empty on Home. */
  fired_rules: { code: string; says: string; tag: Tag }[];
  /** For another day, the lake model run the temperatures come from. */
  model_run_at: string | null;
  /**
   * A walleye port's own facts (docs/LAKES-WALLEYE-SPEC.md, 12): the lake and basin the brief names, the water
   * clarity in the port's words ("Muddy"), and measured waves that are short and steep. Absent everywhere else.
   */
  walleye?: { lake: string; basin: string | null; clarity: string | null; chop: { height_ft: number; period_s: number } | null };
}

/** Where a walleye port is, and its newest measured wave with a period, as the brief's facts take them. */
export interface WalleyePlace { lake: string; basin: string | null; wave: { height_ft: number; period_s: number | null } | null; steep_min_ft: number | null }

const POINT_WORDS = ["north", "north-northeast", "northeast", "east-northeast", "east", "east-southeast", "southeast", "south-southeast",
  "south", "south-southwest", "southwest", "west-southwest", "west", "west-northwest", "northwest", "north-northwest"];
const SECTOR_WORDS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const norm = (deg: number) => ((deg % 360) + 360) % 360;
const pointWord = (deg: number) => POINT_WORDS[Math.round(norm(deg) / 22.5) % 16]!;
const sectorWord = (deg: number) => SECTOR_WORDS[Math.round(norm(deg) / 45) % 8]!;
const cToF = (c: number) => c * 9 / 5 + 32;

/** The surface temperature's change over 24 hours and over a week, in whole °F, from one station's readings. */
export function surfaceChangeFrom(rows: readonly { observed_at: Date; water_temp_c: number }[], now: Date): { change_24h_f: number | null; change_7d_f: number | null } {
  if (!rows.length) return { change_24h_f: null, change_7d_f: null };
  const hoursAgo = (r: { observed_at: Date }) => (now.getTime() - r.observed_at.getTime()) / 3_600_000;
  const sorted = [...rows].sort((a, b) => hoursAgo(a) - hoursAgo(b));
  const newest = sorted[0]!;
  const nearest = (target: number, within: (h: number) => boolean) =>
    sorted.filter((r) => within(hoursAgo(r)) && r !== newest).sort((a, b) => Math.abs(hoursAgo(a) - target) - Math.abs(hoursAgo(b) - target))[0] ?? null;
  const day = nearest(24 + hoursAgo(newest), (h) => Math.abs(h - 24 - hoursAgo(newest)) <= 3);
  // A week back: the oldest the cache keeps is 7 days, so anything from 6 days on counts.
  const week = nearest(168, (h) => h >= 144);
  const f = (r: { water_temp_c: number }) => Math.round(cToF(r.water_temp_c));
  return { change_24h_f: day ? f(newest) - f(day) : null, change_7d_f: week ? f(newest) - f(week) : null };
}

/** The readings of the nearest station that reports a water temperature, over the week the cache keeps. */
export async function surfaceChange(q: Queryable, portId: string, now: Date, maxMiles: number): Promise<{ change_24h_f: number | null; change_7d_f: number | null }> {
  const { rows } = await q.query(
    `with nearest as (
       select s.id from public.port_stations ps join public.stations s on s.id = ps.station_id
       where ps.port_id = $1 and ps.distance_mi <= $2
         and exists (select 1 from public.observations o where o.station_id = s.id and o.water_temp_c is not null and o.observed_at > $3)
       order by ps.distance_mi limit 1)
     select o.observed_at, o.water_temp_c from public.observations o join nearest n on n.id = o.station_id
     where o.water_temp_c is not null and o.observed_at <= $4 and o.observed_at > $5`,
    [portId, maxMiles, new Date(now.getTime() - 6 * 3_600_000), now, new Date(now.getTime() - 8 * 86_400_000)]);
  return surfaceChangeFrom(rows.map((r) => ({ observed_at: new Date(r.observed_at), water_temp_c: Number(r.water_temp_c) })), now);
}

/** The temperature at a depth, read off a profile between its two nearest points. */
function tempAt(profile: readonly { depth_ft: number; temp_f: number }[], depth: number): number | null {
  const sorted = [...profile].sort((a, b) => a.depth_ft - b.depth_ft);
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]!, b = sorted[i]!;
    if (depth >= a.depth_ft && depth <= b.depth_ft) return Math.round(a.temp_f + ((b.temp_f - a.temp_f) * (depth - a.depth_ft)) / Math.max(1, b.depth_ft - a.depth_ft));
  }
  return null;
}

export function briefFacts(rec: Recommendation, opts: { place: "home" | "setup"; surface: { change_24h_f: number | null; change_7d_f: number | null } | null; now: Date; date?: string; walleye?: WalleyePlace | null; clarity_answer?: string | null }): BriefFacts {
  const c = rec.conditions, e = rec.engine;
  const level = rec.temp_source_level;
  const age = c.age_minutes === null ? null : Math.round(c.age_minutes / 60);
  const point = c.model?.points.find((p) => p.label === c.model!.point) ?? null;

  // The break the depth came from: the angler's probe, a buoy's profile, or the lake model, as the water column draws it.
  const probed = rec.probe?.used ? rec.probe : null;
  const measured = !probed && level === 1 && c.temp_profile ? c.temp_profile : null;
  let brk: BriefFacts["break"] = null;
  if (probed?.break_depth_ft != null) brk = { min_ft: probed.break_depth_ft, max_ft: probed.break_depth_ft, temp_f: probed.profile ? tempAt(probed.profile, probed.break_depth_ft) : null, source_level: 0, modeled: false };
  else if (measured) {
    const d = profileBreak(measured, c.limits?.break_min_drop_f ?? 0);
    if (d !== null) brk = { min_ft: d, max_ft: d, temp_f: tempAt(measured, d), source_level: 1, modeled: false };
  } else if (level === "1m" && point?.break_ft) {
    brk = { min_ft: point.break_ft.min, max_ft: point.break_ft.max, temp_f: point.profile ? tempAt(point.profile, point.break_ft.min) : null, source_level: "1m", modeled: true };
  }

  // Measured wind and waves, and the run of wind behind them, speak for today only, never for another day.
  const today = c.day_kind === "today";
  const strip = !today ? undefined : [...(c.wind_strip?.hours ?? [])].sort((a, b) => a.hours_ago - b.hours_ago)[0];
  const wind_now = strip && strip.speed_mph !== null && strip.hours_ago <= 3 ? { from: pointWord(strip.dir_deg), speed_mph: Math.round(strip.speed_mph) } : null;
  let wind_run: BriefFacts["wind_run"] = null;
  if (today && c.wind_history?.length) {
    const counts = new Map<string, number>();
    for (const w of c.wind_history) counts.set(sectorWord(w.dir_deg), (counts.get(sectorWord(w.dir_deg)) ?? 0) + 1);
    const [from, hours] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
    wind_run = { from, hours, of_hours: c.wind_history.length };
  }
  const waves = !today ? null : (c.readings ?? []).find((r) => r.wave_height_ft !== null && r.age_minutes <= 6 * 60)?.wave_height_ft ?? null;

  const first = e.setups[0];
  const fired_rules = opts.place === "setup" && rec.status === "ok" && first
    ? [...new Set(first.rule_codes)].filter((code) => REASONS[code]).map((code) => ({ code, says: REASONS[code]!, tag: (e.fired.find((f) => f.code === code)?.tags[0] ?? "lore") as Tag }))
    : [];
  const target = (e.target ?? "chinook") as string;
  // A walleye port: its lake and basin, its own word for the clarity, and a measured wave named only when it is short and steep.
  const place = target === "walleye" ? opts.walleye ?? null : null;
  const one = (v: number) => Math.round(v * 10) / 10;
  const w = place?.wave ?? null;
  const chop = today && w && w.period_s !== null && place!.steep_min_ft !== null && w.height_ft >= place!.steep_min_ft && isSteep(w.height_ft, w.period_s) ? { height_ft: one(w.height_ft), period_s: one(w.period_s) } : null;
  // The water's clarity is said only where the angler answered it and the brief is theirs alone: never on Home's shared brief, never from a default.
  const said = opts.place === "setup" && opts.clarity_answer !== "unknown" ? clarityName(opts.clarity_answer ?? null, "walleye") : null;
  const walleye = place ? { lake: place.lake, basin: place.basin ? basinName(place.basin).replace(/^the /, "") : null, clarity: said, chop } : null;
  return {
    port: c.port.name, date: opts.date ?? "", day_kind: c.day_kind, place: opts.place,
    readings_at: c.observations_at, reading_age_hours: age, readings_old: today && age !== null && c.age_minutes! > 6 * 60,
    surface: c.water_temp_surface_f === null ? null : {
      temp_f: Math.round(c.water_temp_surface_f), source: c.surface_source === "Measured" ? "measured" : "modeled",
      change_24h_f: opts.surface?.change_24h_f ?? null, change_7d_f: opts.surface?.change_7d_f ?? null,
    },
    break: brk, wind_now, wind_run, waves_ft: waves === null ? null : Math.round(waves),
    alert_in_force: Boolean(c.forecast_panel?.is_today && c.forecast_panel.alerts.length),
    sky: rec.inputs?.sky ?? c.sky ?? null, clarity: rec.inputs?.clarity ?? null,
    // The upwelling rules are Lake Michigan's east shore's: a walleye port has none to report.
    upwelling: target === "walleye" ? null : e.upwelling_likely ?? c.model?.upwelling ?? null,
    season: target === "walleye" ? { cold: Boolean(rec.season?.cold), mode: e.mode ?? null, targets: ["Walleye"], rules: "Walleye rules" } : {
      cold: Boolean(rec.season?.cold), mode: e.mode ?? null, targets: [...(rec.season?.targets ?? ["Chinook"])],
      rules: target === "brown_trout" ? "Brown trout rules" : target === "lake_trout" ? "Lake trout rules" : rec.season?.cold ? "Cold-water rules" : "Chinook rules",
    },
    fired_rules,
    model_run_at: c.model?.run_at ?? null,
    ...(walleye ? { walleye } : {}),
  };
}

/** A walleye port's lake and basin, and the newest wave a station in range measured in the last 6 hours, with its period. */
export async function walleyePlace(q: Queryable, portId: string, now: Date, maxMiles: number): Promise<WalleyePlace | null> {
  const port = (await q.query("select l.name as lake, p.lake as lake_id, p.basin from public.ports p join public.lakes l on l.id = p.lake where p.id = $1", [portId])).rows[0];
  if (!port) return null;
  // From what height a steep wave is named here: the basin's value, then the lake's, then the default (section 8).
  const base = (await q.query("select name, value from public.thresholds where name = 'steep_wave_min_ft'")).rows as Threshold[];
  const scopes = (await q.query("select name, value, species, lake, basin from public.threshold_scopes where name = 'steep_wave_min_ft'")).rows as ThresholdScopeRow[];
  const min = scopedThresholds(base, scopes, { lake: port.lake_id, basin: port.basin ?? null, species: "walleye" })[0]?.value;
  const steepMinFt = min === null || min === undefined || Number.isNaN(Number(min)) ? null : Number(min);
  const wave = (await q.query(
    `select o.wave_height_m, o.wave_period_s from public.port_stations ps join public.observations o on o.station_id = ps.station_id
     where ps.port_id = $1 and ps.distance_mi <= $2 and o.wave_height_m is not null and o.observed_at <= $3 and o.observed_at > $4
     order by ps.distance_mi, o.observed_at desc limit 1`, [portId, maxMiles, now, new Date(now.getTime() - 6 * 3_600_000)])).rows[0];
  return {
    lake: port.lake as string, basin: (port.basin as string | null) ?? null, steep_min_ft: steepMinFt,
    wave: wave ? { height_ft: Number(wave.wave_height_m) * 3.28084, period_s: wave.wave_period_s === null ? null : Number(wave.wave_period_s) } : null,
  };
}

// ---- Reports digest ------------------------------------------------------------

export interface DigestReport {
  port: string; report_date: string; species: string; fished_from?: string;
  water_depth_min_ft: number | null; water_depth_max_ft: number | null;
  lure_depth_min_ft: number | null; lure_depth_max_ft: number | null;
  lures: string[]; distance_mi: number;
}
/** Catches anglers on this app shared for the port, grouped in code. Never a name, a trip or an angler's own numbers. */
export interface AppGroup { anglers: number; catches: number; species: string[]; lure_types: string[]; depth_ft: { min: number; max: number } | null; first: string; last: string }

export interface DigestFacts {
  port: string; window_days: number;
  reports: DigestReport[];
  app: AppGroup | null;
  species: string[];
  depth_ft: { min: number; max: number } | null;
  lure_types: string[];
  /** One for each DNR report row, and one for the grouped row of app anglers. */
  report_count: number;
  newest_report: string | null;
  sources: string[];
}

/**
 * The fewest anglers whose shared catches may be summed for a port: the catch reports floor, min_reporters in
 * report_window_days (owner, 2026-12-01; it was three). The thresholds table holds the live numbers; this is the default.
 */
export const APP_ANGLERS_FLOOR = 5;
export const DIGEST_DAYS = 21;

export function digestFacts(input: { port: string; reports: readonly DigestReport[]; app: AppGroup | null; species: readonly string[] }): DigestFacts {
  // The season's species filter, and only the fields the digest may use: a report's free text never reaches the model.
  const reports = input.reports.filter((r) => input.species.includes(r.species)).map((r): DigestReport => ({
    port: r.port, report_date: r.report_date, species: r.species, ...(r.fished_from ? { fished_from: r.fished_from } : {}),
    water_depth_min_ft: r.water_depth_min_ft, water_depth_max_ft: r.water_depth_max_ft, lure_depth_min_ft: r.lure_depth_min_ft, lure_depth_max_ft: r.lure_depth_max_ft,
    lures: r.lures, distance_mi: r.distance_mi,
  }));
  // The floor is applied where the group is read (appCatchGroup), from the thresholds table.
  const app = input.app;
  const order = (s: string) => { const i = input.species.indexOf(s); return i < 0 ? 99 : i; };
  const species = [...new Set([...reports.map((r) => r.species), ...(app?.species ?? []).filter((s) => input.species.includes(s))])].sort((a, b) => order(a) - order(b));
  const depths = [...reports.flatMap((r) => [r.lure_depth_min_ft, r.lure_depth_max_ft]), app?.depth_ft?.min ?? null, app?.depth_ft?.max ?? null].filter((d): d is number => d !== null);
  const lure_types = [...new Set([
    ...reports.flatMap((r) => (Object.entries(LURE_WORDS) as [string, RegExp][]).filter(([, re]) => r.lures.some((l) => re.test(l))).map(([t]) => t)),
    ...(app?.lure_types ?? []),
  ])];
  const dates = [...reports.map((r) => r.report_date), ...(app ? [app.last] : [])].sort();
  return {
    port: input.port, window_days: DIGEST_DAYS, reports, app, species,
    depth_ft: depths.length ? { min: Math.min(...depths), max: Math.max(...depths) } : null,
    lure_types, report_count: reports.length + (app ? 1 : 0), newest_report: dates.at(-1) ?? null,
    sources: [...(reports.length ? ["Michigan DNR"] : []), ...(app ? ["Anglers on this app"] : [])],
  };
}

/**
 * Catches shared for this port in the window (src/server/catches.ts), grouped. Only rows that may be shown count:
 * share_delay_hours after the catch and not hidden by the owner. The same floor as the catch reports screen: null
 * unless min_reporters different anglers shared at the port in the last report_window_days. Then no shared catch
 * enters the digest at all.
 */
export async function appCatchGroup(q: Queryable, portId: string, now: Date, days = DIGEST_DAYS): Promise<AppGroup | null> {
  const lim = (await q.query("select name, value from public.thresholds where name in ('min_reporters', 'report_window_days')")).rows;
  const read = (name: string, fallback: number) => { const v = lim.find((r) => r.name === name)?.value; return v === null || v === undefined ? fallback : Number(v); };
  const floor = read("min_reporters", APP_ANGLERS_FLOOR), week = read("report_window_days", 7);
  const live = `s.port_id = $1 and not s.hidden and s.visible_at <= $2 and s.catch_date > ($2::timestamptz at time zone 'America/Detroit')::date - $3::int`;
  const recent = Number((await q.query(`select count(distinct s.reporter_hash)::int as n from public.shared_catches s where ${live}`, [portId, now, week])).rows[0].n);
  if (recent < floor) return null;
  const { rows } = await q.query(
    `select count(distinct s.reporter_hash)::int as anglers, count(*)::int as catches,
            coalesce(array_agg(distinct s.species) filter (where s.species is not null), '{}') as species,
            array_agg(distinct s.lure_type) as lure_types,
            min(s.depth_band) as depth_min, max(s.depth_band) as depth_max,
            min(s.catch_date)::text as first, max(s.catch_date)::text as last
     from public.shared_catches s where ${live}`,
    [portId, now, days]);
  const r = rows[0];
  if (!r) return null;
  return {
    anglers: Number(r.anglers), catches: Number(r.catches), species: r.species, lure_types: r.lure_types,
    // Depths are shared in 20 ft bands: the range runs from the top of the shallowest band to the foot of the deepest.
    depth_ft: r.depth_min === null ? null : { min: Number(r.depth_min), max: Number(r.depth_max) + 20 }, first: r.first, last: r.last,
  };
}
