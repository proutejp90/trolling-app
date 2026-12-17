/**
 * Shared catch reports (docs/BUILD-SPEC.md, "Shared catch reports"; docs/PORT-MAP-REPORTS.md, 5).
 *
 * A share is written only from a logged fish (a pass that ended in a hit or a fish landed), only while the angler's
 * sharing is on, and only for fish caught after they turned it on. It holds coarse terms and a hash of a key that
 * only the angler's own row holds, never their id. A port's totals are read here, by the server alone, and only
 * behind the floors: rows show share_delay_hours after the catch, and a port shows anglers' catches only once
 * min_reporters different anglers shared there in report_window_days.
 */
import { fallbackFor, type Fallback } from "@/lib/port-fallback";
import { createHash } from "node:crypto";
import { depthBand, speedBand, timeWindow, zoneFor } from "@/lib/catch-bands";
import { recentFrom, seasonFrom, type DnrRow, type DnrSeason } from "@/lib/catches-dnr";
import type { Queryable } from "./db";
import { charterUsual } from "./charter";
import type { Usual } from "@/lib/charter";
import type { FullSeason } from "@/lib/season-card";
import { charterFull } from "./season-card";
import { portWorked } from "./lakes";

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
/** The same hash in SQL, for a statement that deletes an angler's shares from their key. */
export const REPORTER_HASH_SQL = (keyExpr: string) => `encode(sha256(convert_to((${keyExpr})::text, 'UTF8')), 'hex')`;
const reporterHash = (key: string) => sha(key);
const sourceKey = (key: string, passId: string) => sha(`${key}:${passId}`);

async function limits(q: Queryable) {
  const { rows } = await q.query("select name, value from public.thresholds where name in ('min_reporters', 'report_window_days', 'share_delay_hours', 'max_shares_per_day', 'report_neighbor_miles', 'report_max_age_days')");
  const read = (name: string, fallback: number) => { const v = rows.find((r) => r.name === name)?.value; return v === null || v === undefined ? fallback : Number(v); };
  return { min: read("min_reporters", 5), days: read("report_window_days", 7), delay: read("share_delay_hours", 24), perDay: read("max_shares_per_day", 30), miles: read("report_neighbor_miles", 30), dnrDays: read("report_max_age_days", 21) };
}

const localDate = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/**
 * Brings the share for one of the angler's passes in line with it: written when the pass is a fish caught while
 * sharing was on, taken away when an edit makes it no fish. With sharing off, nothing new is written and what was
 * shared stays until the angler deletes it.
 */
export async function shareFromPass(q: Queryable, userId: string, passId: string): Promise<void> {
  const p = (await q.query(
    `select a.shared_reports, a.share_key::text as share_key, a.shared_since, p.outcome, coalesce(p.hit_at, p.ended_at, p.started_at) as caught,
            p.lure_depth_ft, p.speed_mph, p.water_depth_ft, p.lure_type, p.species, p.finish_id, c.pattern_id, t.port_id,
            coalesce(po.time_zone, 'America/Detroit') as tz
     from public.passes p join public.trips t on t.id = p.trip_id and t.user_id = $1 join public.ports po on po.id = t.port_id
     left join public.colorways c on c.id = p.finish_id
     join public.angler_choices a on a.user_id = $1
     where p.id = $2`, [userId, passId])).rows[0];
  if (!p || p.shared_reports !== "yes") return;
  const key = sourceKey(p.share_key, passId);
  const caught = new Date(p.caught);
  const isFish = p.outcome === "hit" || p.outcome === "landed";
  if (!isFish || !p.shared_since || caught < new Date(p.shared_since)) {
    await q.query("delete from public.shared_catches where source_key = $1", [key]);
    return;
  }
  const lim = await limits(q);
  const date = localDate(caught, p.tz), reporter = reporterHash(p.share_key);
  const today = Number((await q.query("select count(*) from public.shared_catches where reporter_hash = $1 and catch_date = $2 and source_key <> $3", [reporter, date, key])).rows[0].count);
  if (today >= lim.perDay) return;
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  await q.query(
    `insert into public.shared_catches (port_id, zone, catch_date, time_window, species, depth_band, lure_type, pattern_id, colorway_id, speed_band, reporter_hash, source_key, visible_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     on conflict (source_key) do update set port_id = excluded.port_id, zone = excluded.zone, catch_date = excluded.catch_date, time_window = excluded.time_window,
       species = excluded.species, depth_band = excluded.depth_band, lure_type = excluded.lure_type, pattern_id = excluded.pattern_id, colorway_id = excluded.colorway_id,
       speed_band = excluded.speed_band, visible_at = excluded.visible_at`,
    [p.port_id, zoneFor(num(p.water_depth_ft)), date, timeWindow(caught, p.tz), p.species, depthBand(num(p.lure_depth_ft)), p.lure_type, p.pattern_id, p.finish_id,
      speedBand(num(p.speed_mph)), reporter, key, new Date(caught.getTime() + lim.delay * 3_600_000)]);
}

/** Takes away the share for a pass the angler is deleting. */
export async function unsharePass(q: Queryable, userId: string, passId: string): Promise<void> {
  const key = (await q.query("select share_key::text as k from public.angler_choices where user_id = $1", [userId])).rows[0]?.k as string | undefined;
  if (key) await q.query("delete from public.shared_catches where source_key = $1", [sourceKey(key, passId)]);
}

/** "Delete what I shared before": every share this angler made, gone from every total at once. Returns how many. */
export async function deleteShares(q: Queryable, userId: string): Promise<number> {
  const { rowCount } = await q.query(
    `delete from public.shared_catches where reporter_hash = (select ${REPORTER_HASH_SQL("share_key")} from public.angler_choices where user_id = $1)`, [userId]);
  return rowCount ?? 0;
}

/** How many of the angler's shares there are, for the settings card. */
export async function shareCount(q: Queryable, userId: string): Promise<number> {
  return Number((await q.query(
    `select count(*) from public.shared_catches where reporter_hash = (select ${REPORTER_HASH_SQL("share_key")} from public.angler_choices where user_id = $1)`, [userId])).rows[0].count);
}

export interface Count { name: string; n: number }
export interface Band { band: number; n: number }
export interface PatternCount { id: string; name: string; base_color: string | null; n: number }
/** `fallback` is set only for a port on a lake with basins: which level of the new-port order this is, and its label. */
/** The lake model at the port's mid point today (docs/CATCHES-DNR.md, 2): null when the model has nothing recent. */
export interface LakeToday { surface_f: number | null; break_ft: number | null; bottom_ft: number; at: string }
interface Common {
  port: string; sharer: boolean; window_days: number; needed: number; fallback?: Fallback;
  /** What's working from the DNR's weekly reports, with no anglers needed (docs/CATCHES-DNR.md, 2). */
  season: DnrSeason; lake: LakeToday | null;
  /** What the DNR's charter logs usually give here by month (docs/CHARTER-MONTHS.md); null where there are none. */
  usual: Usual | null;
  /** The port's whole charter season, kept fish, on the season card's rules (docs/SEASON-CARD.md); null where none. */
  full: FullSeason | null;
  /** The port's month today, 1 to 12, for the card's line about this month. */
  month: number;
}
export type CatchReport =
  | (Common & { state: "few"; reporters: number; dnr: { report_date: string; text: string | null } | null })
  | (Common & {
    state: "report"; ports: string[]; anglers: number; catches: number; newest: string;
    species: Count[]; depth: Band[]; lure_types: Count[];
    /** Only for anglers who share: null for everyone else, so no pattern name or speed leaves the server. */
    patterns: PatternCount[] | null; pattern_total: number | null; speeds: Band[] | null;
  });

function miles(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = (d: number) => (d * Math.PI) / 180, R = 3958.8;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLon - aLon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The port's boat reports from the last 240 days, so the off-season still shows last fall. */
async function dnrSeason(q: Queryable, portId: string, today: string, recentDays: number): Promise<DnrSeason> {
  const rows = (await q.query(
    `select u.report_date::text as report_date, u.species, u.fished_from, u.source_paragraph, u.lures, u.colors,
            u.lure_depth_min_ft::float as lure_depth_min_ft, u.lure_depth_max_ft::float as lure_depth_max_ft,
            u.water_depth_min_ft::float as water_depth_min_ft, u.water_depth_max_ft::float as water_depth_max_ft
       from public.usable_report_rows u
      where u.port_id = $1 and u.report_date <= $2::date and u.report_date > $2::date - 240
      order by u.report_date`, [portId, today])).rows as DnrRow[];
  const reports = seasonFrom(rows.map((r) => ({ ...r, lures: r.lures ?? [], colors: r.colors ?? [] })));
  return { reports, recent: recentFrom(reports, today, recentDays), last_report: reports.at(-1)?.report_date ?? null };
}

/** The newest modeled hour at the port's mid point, within the last two days. */
async function lakeToday(q: Queryable, portId: string, now: Date): Promise<LakeToday | null> {
  const r = (await q.query(
    `select mp.bottom_depth_m::float as bottom_m, pr.surface_temp_c::float as surface_c, pr.break_depth_m::float as break_m, pr.valid_at
       from public.model_points mp join public.model_profiles pr on pr.model_point_id = mp.id
      where mp.port_id = $1 and mp.label = 'mid' and pr.valid_at <= $2 and pr.valid_at > $2::timestamptz - interval '2 days'
      order by pr.valid_at desc limit 1`, [portId, now])).rows[0];
  if (!r) return null;
  const ft = (m: number | null) => (m === null ? null : Math.round(m * 3.281));
  return { surface_f: r.surface_c === null ? null : Math.round(r.surface_c * 9 / 5 + 32), break_ft: ft(r.break_m), bottom_ft: ft(r.bottom_m)!, at: new Date(r.valid_at).toISOString() };
}

/** A port's catches over the window: the floor first, then the totals, with patterns and speeds for sharers only. */
export async function catchReport(q: Queryable, ask: { port: string; nearby: boolean; userId: string | null; now: Date }): Promise<CatchReport> {
  const lim = await limits(q);
  const all = (await q.query(`select id, name, lat, lon, coalesce(time_zone, 'America/Detroit') as tz, basin from public.ports where ${portWorked()} order by lat desc`)).rows as { id: string; name: string; lat: number; lon: number; tz: string; basin: string | null }[];
  const home = all.find((p) => p.name === ask.port);
  if (!home) throw new Error(`unknown port ${ask.port}`);
  const sharer = ask.userId ? (await q.query("select 1 from public.angler_choices where user_id = $1 and shared_reports = 'yes'", [ask.userId])).rowCount! > 0 : false;
  const today = localDate(ask.now, home.tz);
  // Rows in the window that may be shown: old enough, not hidden by the owner, caught in the last window_days days.
  const live = `not s.hidden and s.visible_at <= $2 and s.catch_date > $3::date - $4::int`;
  const base = [ask.now, today, lim.days] as const;
  const reportersAt = async (ids: string[]) => {
    const { rows } = await q.query(`select s.port_id, count(distinct s.reporter_hash)::int as n from public.shared_catches s where s.port_id = any($1) and ${live} group by s.port_id`, [ids, ...base]);
    return new Map(rows.map((r) => [r.port_id as string, Number(r.n)]));
  };
  const common: Common = { port: home.name, sharer, window_days: lim.days, needed: lim.min, season: await dnrSeason(q, home.id, today, lim.dnrDays), lake: await lakeToday(q, home.id, ask.now), usual: await charterUsual(q, { id: home.id }), full: await charterFull(q, home.id), month: Number(today.slice(5, 7)) };
  const here = (await reportersAt([home.id])).get(home.id) ?? 0;
  let ports = [home];
  // A port on a lake with basins falls back to its basin's figures, then the agency's report, then the starting pattern.
  const basinPorts = home.basin ? all.filter((p) => p.basin === home.basin) : [];
  const basinAnglers = home.basin && here < lim.min
    ? Number((await q.query(`select count(distinct s.reporter_hash)::int as n from public.shared_catches s where s.port_id = any($1) and ${live}`, [basinPorts.map((p) => p.id), ...base])).rows[0].n) : 0;
  const wholeBasin = Boolean(home.basin) && here < lim.min && basinAnglers >= lim.min;
  if (here < lim.min && !wholeBasin) {
    const dnr = (await q.query(
      `select u.report_date::text as report_date, u.source_paragraph, r.source from public.usable_report_rows u join public.reports r on r.id = u.report_id
       where u.port_id = $1 and u.report_date <= $2::date and u.report_date > $2::date - $3::int order by u.report_date desc, (u.species = 'chinook') desc limit 1`,
      [home.id, today, lim.dnrDays])).rows[0];
    const fallback = home.basin ? { fallback: fallbackFor({ min: lim.min, port_anglers: here, basin: { id: home.basin, anglers: basinAnglers }, report: dnr ? { source: dnr.source, report_date: dnr.report_date } : null }) } : {};
    return { ...common, ...fallback, state: "few", reporters: here, dnr: dnr ? { report_date: dnr.report_date, text: (dnr.source_paragraph as string | null)?.trim() || null } : null };
  }
  if (home.basin) common.fallback = fallbackFor({ min: lim.min, port_anglers: here, basin: { id: home.basin, anglers: basinAnglers }, report: null });

  if (wholeBasin) {
    // The basin's figures are the basin's ports and nothing else: a level is never mixed with another.
    ports = basinPorts;
  } else if (ask.nearby) {
    // With nearby: neighbors within report_neighbor_miles, each counted only when it meets the floor on its own.
    const near = all.filter((p) => p.id !== home.id && miles(Number(home.lat), Number(home.lon), Number(p.lat), Number(p.lon)) <= lim.miles);
    const counts = await reportersAt(near.map((p) => p.id));
    ports = [home, ...near.filter((p) => (counts.get(p.id) ?? 0) >= lim.min)];
  }
  const ids = ports.map((p) => p.id);
  const where = `s.port_id = any($1) and ${live}`;
  const args = [ids, ...base];
  const head = (await q.query(`select count(distinct s.reporter_hash)::int as anglers, count(*)::int as catches, max(s.catch_date)::text as newest from public.shared_catches s where ${where}`, args)).rows[0];
  const counts = async (col: string) => (await q.query(`select s.${col} as k, count(*)::int as n from public.shared_catches s where ${where} and s.${col} is not null group by 1 order by 2 desc, 1`, args)).rows;
  const bands = async (col: string) => (await q.query(`select s.${col} as k, count(*)::int as n from public.shared_catches s where ${where} and s.${col} is not null group by 1 order by 1`, args)).rows.map((r) => ({ band: Number(r.k), n: Number(r.n) }));
  let patterns: PatternCount[] | null = null, patternTotal: number | null = null, speeds: Band[] | null = null;
  if (sharer) {
    // Each angler counts once per pattern per day, so one angler's busy morning cannot top the list.
    const rows = (await q.query(
      `select pt.id, pt.canonical_name as name, pt.base_color, count(distinct (s.reporter_hash, s.catch_date))::int as n
       from public.shared_catches s join public.patterns pt on pt.id = s.pattern_id where ${where} group by pt.id order by 4 desc, 2`, args)).rows;
    patternTotal = rows.reduce((t, r) => t + Number(r.n), 0);
    patterns = rows.slice(0, 4).map((r) => ({ id: r.id, name: r.name, base_color: r.base_color, n: Number(r.n) }));
    speeds = await bands("speed_band");
  }
  return {
    ...common, state: "report", ports: ports.map((p) => p.name), anglers: Number(head.anglers), catches: Number(head.catches), newest: head.newest,
    species: (await counts("species")).map((r) => ({ name: r.k, n: Number(r.n) })),
    depth: await bands("depth_band"),
    lure_types: (await counts("lure_type")).slice(0, 4).map((r) => ({ name: r.k, n: Number(r.n) })),
    patterns, pattern_total: patternTotal, speeds,
  };
}
