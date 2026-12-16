/**
 * The lookups Ask Waypoint may call (docs/ASK-TERN.md, 1), and nothing else. Each is a typed input and a typed result,
 * built from the services the app already has: the recommendation (conditions, setups, rules), the DNR's report
 * rows, shared catch reports, the angler's own log and the catalog. No new data source, no web, no writes.
 */
import { z } from "zod";
import { REASONS, TYPE_NAME } from "@/lib/reasons";
import type { DataPass } from "@/lib/log-stats";
import { catchReport } from "../catches";
import { charterUsual } from "../charter";
import { seasonAnswer, type SeasonAnswer } from "@/lib/charter";
import type { Queryable } from "../db";
import { loadLogData } from "../log/data";
import { recommend, type Recommendation } from "../recommend";
import { loadReportRows, onePerReport } from "../reports/use";
import { bundledRuleset, loadRuleset, type Ruleset } from "../ruleset";
import { briefFacts } from "../summaries/facts";
import { lurePhotos } from "../lure-photos";
import { setupTargetFor } from "@/lib/boat";
import { depthLabel, depthLine, methodWords, UNKNOWN_DEPTH, type MyDepth } from "@/lib/dive-depth";
import { listMyDepths } from "../depths";
import type { Fallback } from "@/lib/port-fallback";
import { portLinks, type NoticeKind } from "../limits";
import { portIn, resolvePlaceTime, type PlaceCtx, type PlaceTime } from "./place-time";
import { summarizeWorking, type Working } from "./working";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const port = z.string().min(1).max(80);
const part = z.enum(["now", "first_light", "morning", "midday", "evening"]);
const species = z.enum(["chinook", "coho", "steelhead", "brown_trout", "lake_trout", "salmon", "trout", "walleye"]);
/** Where the fish are marking on the angler's sonar, when the question says: a walleye port's one depth question. */
const marks = z.number().min(0).max(200);
const jurisdiction = z.enum(["MI", "WI", "IL", "IN", "OH", "PA", "NY", "ON"]);
const target = z.enum(["chinook", "brown_trout", "lake_trout"]);

/** Each lookup's input. The model's plan is checked against these before anything runs. */
export const LOOKUP_INPUTS = {
  get_conditions: z.object({ port, date: isoDate, part_of_day: part.nullish() }).strict(),
  get_whats_working: z.object({ port, species: species.nullish(), days: z.number().int().min(1).max(21).default(21) }).strict(),
  get_recommendation: z.object({ port, date: isoDate, part_of_day: part.nullish(), species: target.nullish(), marks_depth_ft: marks.nullish() }).strict(),
  explain_recommendation: z.object({ recommendation_id: z.string().uuid().nullish(), port: port.nullish(), date: isoDate.nullish(), part_of_day: part.nullish(), species: target.nullish(), marks_depth_ft: marks.nullish() }).strict()
    .refine((x) => x.recommendation_id || (x.port && x.date), "Give the recommendation's id, or its port and date."),
  get_my_log: z.object({
    port: port.nullish(), month: z.object({ year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12) }).nullish(),
    from: isoDate.nullish(), to: isoDate.nullish(), depth_min_ft: z.number().min(0).max(400).nullish(), depth_max_ft: z.number().min(0).max(400).nullish(),
    lure_type: z.enum(["spoon", "flasher_fly", "meat_rig", "plug", "crankbait", "crawler_harness"]).nullish(), species: species.nullish(),
  }).strict(),
  get_season: z.object({ port, species: species.nullish(), month: z.number().int().min(1).max(12).nullish() }).strict(),
  search_catalog: z.object({ text: z.string().min(1).max(120), lure_type: z.enum(["spoon", "plug", "fly", "meat_rig", "attractor", "crankbait", "crawler_harness"]).nullish(), colors: z.array(z.string().min(1).max(40)).max(4).nullish() }).strict(),
  resolve_place_time: z.object({ text: z.string().min(1).max(300) }).strict(),
  get_port_links: z.object({ port, jurisdiction: jurisdiction.nullish(), notice: z.enum(["algae", "low_oxygen"]).nullish() }).strict(),
  get_my_depths: z.object({ text: z.string().min(1).max(300) }).strict(),
} as const;
export type LookupName = keyof typeof LOOKUP_INPUTS;
export const LOOKUP_NAMES = Object.keys(LOOKUP_INPUTS) as LookupName[];
/** Lookups that read the signed-in angler's own data. */
export const PRIVATE_LOOKUPS: readonly LookupName[] = ["get_my_log", "get_my_depths"];

/** One line each, for the model's tool list. */
export const LOOKUP_HELP: Record<LookupName, string> = {
  get_conditions: "Water and weather at a port on a date: surface temperature, break depth, wind, waves, sky, marine forecast text and alerts, each with its source and age.",
  get_whats_working: "What DNR fishing reports and shared catches say about a port and its neighbors over the last days: lure depths, water depths, lures and colors with counts.",
  get_recommendation: "The app's recommended setups for a port, date and fish: lures, colors, depths, speeds and confidence.",
  explain_recommendation: "The reasons the app gave for a recommendation: the rules that chose it and why other lure types were dropped.",
  get_my_log: "The signed-in angler's own logged passes, filtered by port, month or dates, depth band, lure type or species: what was run, hits and hours.",
  get_season: "What the DNR's charter logs usually give at a port by month: fish per 100 angler hours, with the hours and years behind each rate. Waypoint's calculation from DNR data.",
  search_catalog: "Lures and colors in the catalog matching words such as a maker, model or color.",
  resolve_place_time: "The port, date and part of day a question is about, from its words.",
  get_my_depths: "The signed-in angler's own dive depths for the lure the words name: how far back the line was and how deep the lure ran. The app keeps no dive chart of its own.",
  get_port_links: "Links out for a port: the page of the agency that sets its limits, seasons and licence rules (the port's own, or the jurisdiction asked about), and whether its lake's algae or low oxygen forecast notice is showing now. Links and status only, never a rule.",
};

export interface ConditionsData {
  port: string; date: string; day_kind: string; part_of_day: string | null;
  surface: { temp_f: number; source: "measured" | "modeled"; station: string | null; age_minutes: number | null } | null;
  break: { min_ft: number; max_ft: number; source: string } | null;
  wind: { from: string | null; mph: { min: number; max: number }; source: "buoy" | "forecast" } | null;
  waves: { ft: number; source: "buoy" | "forecast"; station: string | null; age_minutes: number | null } | null;
  sky: string | null;
  marine: { zone: string; text: string; issued_at: string | null } | null;
  alerts: { event: string; headline: string; url: string }[];
  more_url: string;
  /** A walleye port: its answers do not speak of a temperature break. */
  walleye?: boolean;
  /** "Buoy 45024 · 40 min old", or how the readings were got. */
  source: string;
  missing: string[];
}
export interface RecommendationData {
  port: string; date: string; status: string; recommendation_id: string | null; confidence: string; target: string;
  depth_ft: { min: number; max: number } | null; speed_mph: { min: number; max: number } | null;
  setups: { rank: number; lure_type: string; lure: string; finish: string; depth_ft: { min: number; max: number }; speed_mph: { min: number; max: number } }[];
  questions: string[];
  /** Where the depth came from, as the result screen says it ("your sonar marks"). A depth is never said without it. */
  depth_label?: string | null;
}
export interface DepthsData {
  /** The lure the words named, as the angler's depths name it. Null when none of their depths is for a lure in the words. */
  lure: string | null;
  /** "80 ft back at 2 mph: 18 ft down", newest first. */
  rows: { line: string; how: string }[];
  /** What every depth from here is labeled with. */
  label: string;
  /** Said when the angler has no depth for the lure: the app's own starting line. */
  unknown: string;
}
export interface LinksData {
  port: string; lake: string;
  /** The agency page asked about: the jurisdiction the question named, else the port's own. Null when the app has no page for it. */
  link: { jurisdiction: string; name: string; url: string } | null;
  /** The jurisdiction asked about, named, when the app has no page for it. */
  asked: string | null;
  /** The lake's notices that cover this port, and whether each is showing now. */
  notices: { kind: NoticeKind; text: string; url: string; showing: boolean }[];
  notice_asked: NoticeKind | null;
}
export interface ExplainData { port: string; date: string; first: string | null; reasons: { code: string; text: string }[]; dropped: { lure_type: string; reason: string }[] }
export interface LogSummary {
  signed_in: boolean; passes: number; hits: number; landed: number; hours: number;
  depth_ft: { min: number; max: number } | null;
  /** Hits' depths in 10 ft bands. */
  bands: { from: number; to: number; passes: number; hits: number }[];
  lures: { name: string; passes: number; hits: number }[];
  ports: string[]; filters: string[]; missing: string[];
}
export interface CatalogHit { lure_id: string; lure: string; lure_type: string; finish_id: string | null; finish: string | null; photo: string | null }
export type LookupResult =
  | { lookup: "get_conditions"; input: z.infer<typeof LOOKUP_INPUTS.get_conditions>; data: ConditionsData }
  | { lookup: "get_whats_working"; input: z.infer<typeof LOOKUP_INPUTS.get_whats_working>; data: Working }
  | { lookup: "get_recommendation"; input: z.infer<typeof LOOKUP_INPUTS.get_recommendation>; data: RecommendationData }
  | { lookup: "explain_recommendation"; input: z.infer<typeof LOOKUP_INPUTS.explain_recommendation>; data: ExplainData }
  | { lookup: "get_my_log"; input: z.infer<typeof LOOKUP_INPUTS.get_my_log>; data: LogSummary }
  | { lookup: "get_season"; input: z.infer<typeof LOOKUP_INPUTS.get_season>; data: SeasonAnswer }
  | { lookup: "search_catalog"; input: z.infer<typeof LOOKUP_INPUTS.search_catalog>; data: { hits: CatalogHit[] } }
  | { lookup: "resolve_place_time"; input: z.infer<typeof LOOKUP_INPUTS.resolve_place_time>; data: PlaceTime }
  | { lookup: "get_port_links"; input: z.infer<typeof LOOKUP_INPUTS.get_port_links>; data: LinksData }
  | { lookup: "get_my_depths"; input: z.infer<typeof LOOKUP_INPUTS.get_my_depths>; data: DepthsData };

export interface LookupCtx {
  db: Queryable | null; now: Date; user: { id: string } | null;
  timeZone: string; current: string | null; home: string | null;
  /** The ports this person is offered, with their lakes, for lake and basin names (docs/LAKES-WALLEYE-SPEC.md, 12). */
  place?: Pick<PlaceCtx, "portRows" | "lakes" | "lastByLake" | "busiest">;
  /** The question's port is a walleye port: catalog searches read the walleye lures. */
  walleye?: boolean;
}

/** Walleye for a walleye port, as the port's `target_species` says; salmon and trout everywhere else. */
export const isWalleyePort = (p: { target_species?: string[] | null } | undefined) => setupTargetFor(p?.target_species ?? null) === "walleye";

/** The recommendation behind three lookups, worked out once a question. */
class Memo {
  private recs = new Map<string, Promise<Recommendation>>();
  private ruleset: Promise<Ruleset> | null = null;
  constructor(private ctx: LookupCtx) {}
  rec(port: string, date: string, part: string | null | undefined, species: string | null | undefined, marksFt?: number | null) {
    const key = [port, date, part ?? "", species ?? "", marksFt ?? ""].join("|");
    let p = this.recs.get(key);
    if (!p) {
      p = recommend({ port, date, ...(part ? { time_window: part as "now" } : {}), ...(species ? { target: species as "chinook" } : {}), answers: marksFt != null ? { marks_depth_ft: marksFt } : {} }, { db: this.ctx.db, now: this.ctx.now, store: false, user: this.ctx.user });
      this.recs.set(key, p);
    }
    return p;
  }
  rules() { return (this.ruleset ??= this.ctx.db ? loadRuleset(this.ctx.db) : Promise.resolve(bundledRuleset())); }
}
export const newMemo = (ctx: LookupCtx) => new Memo(ctx);

const WINDOW: Record<string, [number, number]> = { first_light: [5, 9], morning: [6, 12], midday: [11, 15], evening: [16, 21] };
const hourAt = (iso: string, tz: string) => Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(new Date(iso)));
const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]!;

async function conditions(i: z.infer<typeof LOOKUP_INPUTS.get_conditions>, memo: Memo, ctx: LookupCtx): Promise<ConditionsData> {
  const rec = await memo.rec(i.port, i.date, i.part_of_day, null);
  const c = rec.conditions, f = briefFacts(rec, { place: "home", surface: null, now: ctx.now, date: i.date });
  const panel = c.forecast_panel, tz = panel.time_zone;
  const inWindow = (iso: string) => {
    const w = i.part_of_day && i.part_of_day !== "now" ? WINDOW[i.part_of_day] : null;
    return iso.startsWith(i.date) || new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso)) === i.date ? (!w || (hourAt(iso, tz) >= w[0] && hourAt(iso, tz) < w[1])) : false;
  };
  const hours = panel.hours.filter((h) => inWindow(h.valid_at) && h.wind_speed_mph !== null);
  const wind: ConditionsData["wind"] = f.wind_now
    ? { from: f.wind_now.from, mph: { min: f.wind_now.speed_mph, max: f.wind_now.speed_mph }, source: "buoy" }
    : hours.length ? { from: hours[0]!.wind_dir_deg !== null ? compass(hours[0]!.wind_dir_deg) : null, mph: { min: Math.round(Math.min(...hours.map((h) => h.wind_speed_mph!))), max: Math.round(Math.max(...hours.map((h) => h.wind_speed_mph!))) }, source: "forecast" } : null;
  const fw = (panel.forecast_waves?.hours ?? []).filter((h) => inWindow(h.valid_at));
  const waves: ConditionsData["waves"] = panel.observed_waves && c.is_today && (!i.part_of_day || i.part_of_day === "now")
    ? { ft: Math.round(panel.observed_waves.height_ft * 10) / 10, source: "buoy", station: panel.observed_waves.station, age_minutes: panel.observed_waves.age_minutes }
    : fw.length ? { ft: Math.round(Math.max(...fw.map((h) => h.height_ft)) * 10) / 10, source: "forecast", station: null, age_minutes: null } : null;
  const station = c.surface_station ?? (c.temp_station ? { name: c.temp_station.name, distance_mi: c.temp_station.distance_mi, age_minutes: c.age_minutes ?? 0 } : null);
  const source = station && c.is_today ? `${station.name} · ${station.age_minutes < 90 ? `${station.age_minutes} min` : `${Math.round(station.age_minutes / 60)} h`} old`
    : f.break?.modeled || f.surface?.source === "modeled" ? "NOAA lake model" : "Forecast";
  const missing: string[] = [];
  const walleye = isWalleyePort((await memo.rules()).ports.find((p) => p.name === c.port.name));
  if (!f.break && !walleye) missing.push(`No temperature break for ${c.port.name} on this date: no buoy profile, probe reading or lake model run covers it.`);
  if (!f.surface) missing.push("No surface temperature reading near this port.");
  return {
    port: c.port.name, date: i.date, day_kind: c.day_kind, part_of_day: i.part_of_day ?? null,
    surface: f.surface ? { temp_f: f.surface.temp_f, source: f.surface.source, station: station?.name ?? null, age_minutes: station?.age_minutes ?? null } : null,
    break: f.break ? { min_ft: f.break.min_ft, max_ft: f.break.max_ft, source: f.break.source_level === 0 ? "your probe" : f.break.source_level === 1 ? "buoy profile" : "NOAA lake model" } : null,
    wind, waves, sky: f.sky,
    marine: panel.marine ? { zone: panel.marine.zone, text: panel.marine.text, issued_at: panel.marine.issued_at } : null,
    alerts: panel.alerts.map((a) => ({ event: a.event, headline: a.headline, url: a.url })),
    more_url: panel.more_url, walleye, source, missing,
  };
}

const SPECIES_ROWS: Record<string, string[]> = {
  chinook: ["chinook", "salmon"], coho: ["coho", "salmon"], salmon: ["chinook", "coho", "salmon"], steelhead: ["steelhead", "trout"],
  brown_trout: ["brown_trout", "trout"], lake_trout: ["lake_trout", "trout"], trout: ["brown_trout", "lake_trout", "steelhead", "trout"], walleye: ["walleye"],
};
async function whatsWorking(i: z.infer<typeof LOOKUP_INPUTS.get_whats_working>, memo: Memo, ctx: LookupCtx): Promise<Working> {
  const rules = await memo.rules();
  const p = rules.ports.find((x) => x.name.toLowerCase() === i.port.toLowerCase());
  if (!p) throw new Error(`unknown port ${i.port}`);
  const floor = Number(rules.thresholds.find((t) => t.name === "min_reporters")?.value ?? 5);
  const miles = Number(rules.thresholds.find((t) => t.name === "report_neighbor_miles")?.value ?? 30);
  // The port decides the fish (docs/LAKES-WALLEYE-SPEC.md, 12): a walleye port's reports are its walleye lines, whatever was asked.
  const walleye = isWalleyePort(p);
  const sp = walleye ? SPECIES_ROWS.walleye! : SPECIES_ROWS[i.species ?? "salmon"] ?? SPECIES_ROWS.salmon!;
  const rows = ctx.db ? onePerReport(await loadReportRows(ctx.db, p, ctx.now, i.days, miles, { species: sp, shore: !walleye && (i.species === "brown_trout" || i.species === "trout") })) : [];
  // Shared catches, behind the catch reports' floor: below it nothing of them is used.
  let shared = null, fallback: Fallback | null = null;
  if (ctx.db) {
    try {
      const r = await catchReport(ctx.db, { port: p.name, nearby: true, userId: null, now: ctx.now });
      fallback = r.fallback ?? null;
      shared = r.state === "few" ? { state: "few" as const, reporters: r.reporters } : { state: "report" as const, anglers: r.anglers, catches: r.catches, depth: r.depth, lure_types: r.lure_types, species: r.species, speeds: null };
    } catch { shared = null; }
  }
  return summarizeWorking({ port: p.name, windowDays: i.days, rows, shared, floor, now: ctx.now, ...(walleye ? { walleye: true, fallback } : {}) });
}

async function recommendation(i: z.infer<typeof LOOKUP_INPUTS.get_recommendation>, memo: Memo): Promise<RecommendationData> {
  const rec = await memo.rec(i.port, i.date, i.part_of_day, i.species, i.marks_depth_ft);
  const e = rec.engine;
  return {
    port: rec.conditions.port.name, date: i.date, status: rec.status, recommendation_id: rec.recommendation_id ?? null, confidence: rec.confidence, target: e.target,
    depth_ft: e.depth_ft, speed_mph: e.spread_speed_mph,
    setups: e.setups.map((s) => ({ rank: s.rank, lure_type: (TYPE_NAME as Record<string, string>)[s.lure_type] ?? s.lure_type, lure: s.lure_name, finish: s.finish_name, depth_ft: s.depth_ft, speed_mph: s.speed_mph })),
    questions: rec.questions, depth_label: e.depth_ft ? rec.sources.depth : null,
  };
}

/** The angler's own depths for the lure their words name: a row counts when its maker's name is in the words. */
export function summarizeDepths(rows: readonly MyDepth[], text: string): DepthsData {
  const said = ` ${text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
  const named = rows.filter((r) => r.lure_name && said.includes(` ${r.lure_name.toLowerCase().split(/\s+/)[0]} `));
  const lure = named[0]?.lure_name ?? null;
  return {
    lure, rows: named.filter((r) => r.lure_name === lure).slice(0, 3).map((r) => ({ line: depthLine(r), how: methodWords(r.method) })),
    label: depthLabel("mine"), unknown: UNKNOWN_DEPTH,
  };
}

const JURISDICTION_NAME: Record<string, string> = { MI: "Michigan", WI: "Wisconsin", IL: "Illinois", IN: "Indiana", OH: "Ohio", PA: "Pennsylvania", NY: "New York", ON: "Ontario" };
async function links(i: z.infer<typeof LOOKUP_INPUTS.get_port_links>, memo: Memo, ctx: LookupCtx): Promise<LinksData> {
  const p = (await memo.rules()).ports.find((x) => x.name.toLowerCase() === i.port.toLowerCase());
  if (!p) throw new Error(`unknown port ${i.port}`);
  const lake = ctx.place?.lakes?.find((l) => l.id === p.lake)?.name ?? "Lake Michigan";
  const found = ctx.db ? await portLinks(ctx.db, p.name, ctx.now) : { own: null, byCode: {}, notices: [] };
  const code = i.jurisdiction ?? found.own;
  const url = code ? found.byCode[code] : undefined;
  return {
    port: p.name, lake,
    link: code && url ? { jurisdiction: code, name: JURISDICTION_NAME[code] ?? code, url } : null,
    asked: code && !url ? JURISDICTION_NAME[code] ?? code : null,
    notices: found.notices, notice_asked: i.notice ?? null,
  };
}

async function explain(i: z.infer<typeof LOOKUP_INPUTS.explain_recommendation>, memo: Memo, ctx: LookupCtx): Promise<ExplainData> {
  let portName = i.port ?? null, date = i.date ?? null;
  if (i.recommendation_id && ctx.db) {
    const row = (await ctx.db.query("select p.name, r.requested_for::text as date from public.recommendations r join public.ports p on p.id = r.port_id where r.id = $1 and (r.user_id is null or r.user_id = $2)", [i.recommendation_id, ctx.user?.id ?? null])).rows[0];
    if (row) { portName = row.name; date = row.date; }
  }
  if (!portName || !date) return { port: portName ?? "", date: date ?? "", first: null, reasons: [], dropped: [] };
  const rec = await memo.rec(portName, date, i.part_of_day, i.species, i.marks_depth_ft);
  const first = rec.engine.setups[0];
  return {
    port: rec.conditions.port.name, date,
    first: first ? `${first.lure_name}, ${first.finish_name}` : null,
    reasons: first ? [...new Set(first.rule_codes)].filter((c) => REASONS[c]).map((code) => ({ code, text: REASONS[code]! })) : [],
    dropped: rec.engine.dropped_types.map((d) => ({ lure_type: (TYPE_NAME as Record<string, string>)[d.lure_type] ?? d.lure_type, reason: d.reason })),
  };
}

const monthOf = (iso: string) => ({ year: Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", year: "numeric" }).format(new Date(iso))), month: Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", month: "numeric" }).format(new Date(iso))) });
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The angler's passes, filtered and summed. Only ever their own, and only signed in. */
export function summarizeLog(passes: readonly DataPass[], i: z.infer<typeof LOOKUP_INPUTS.get_my_log>): LogSummary {
  const filters: string[] = [];
  if (i.port) filters.push(i.port);
  if (i.month) filters.push(`${MONTH_NAMES[i.month.month - 1]} ${i.month.year}`);
  if (i.from || i.to) filters.push(`${i.from ?? "the start"} to ${i.to ?? "today"}`);
  if (i.depth_min_ft != null || i.depth_max_ft != null) filters.push(`${i.depth_min_ft ?? 0} to ${i.depth_max_ft ?? 400} ft`);
  if (i.lure_type) filters.push((TYPE_NAME as Record<string, string>)[i.lure_type] ?? i.lure_type);
  const keep = passes.filter((p) => (!i.port || p.port.toLowerCase() === i.port.toLowerCase())
    && (!i.month || (monthOf(p.started_at).year === i.month.year && monthOf(p.started_at).month === i.month.month))
    && (!i.from || p.started_at.slice(0, 10) >= i.from) && (!i.to || p.started_at.slice(0, 10) <= i.to)
    && (i.depth_min_ft == null || (p.lure_depth_ft ?? -1) >= i.depth_min_ft) && (i.depth_max_ft == null || (p.lure_depth_ft ?? 9999) <= i.depth_max_ft)
    && (!i.lure_type || p.lure_type === i.lure_type)
    && (!i.species || (p.outcome === "landed" ? (SPECIES_ROWS[i.species] ?? [i.species]).includes(p.species ?? "") : true)));
  const hit = (p: DataPass) => p.outcome !== "no_hit";
  const hours = Math.round(keep.reduce((s, p) => s + Math.max(0, Date.parse(p.ended_at) - Date.parse(p.started_at)) / 3_600_000, 0) * 10) / 10;
  const depths = keep.filter(hit).map((p) => p.lure_depth_ft).filter((d): d is number => d !== null);
  const bands = new Map<number, { passes: number; hits: number }>();
  for (const p of keep) if (p.lure_depth_ft !== null) { const b = Math.floor(p.lure_depth_ft / 10) * 10; const x = bands.get(b) ?? { passes: 0, hits: 0 }; x.passes++; if (hit(p)) x.hits++; bands.set(b, x); }
  const lures = new Map<string, { passes: number; hits: number }>();
  for (const p of keep) { const name = p.lure_name ?? p.lure_name_text ?? (TYPE_NAME as Record<string, string>)[p.lure_type] ?? p.lure_type; const x = lures.get(name) ?? { passes: 0, hits: 0 }; x.passes++; if (hit(p)) x.hits++; lures.set(name, x); }
  return {
    signed_in: true, passes: keep.length, hits: keep.filter(hit).length, landed: keep.filter((p) => p.outcome === "landed").length, hours,
    depth_ft: depths.length ? { min: Math.min(...depths), max: Math.max(...depths) } : null,
    bands: [...bands.entries()].sort((a, b) => a[0] - b[0]).map(([from, x]) => ({ from, to: from + 10, ...x })),
    lures: [...lures.entries()].map(([name, x]) => ({ name, ...x })).sort((a, b) => b.hits - a.hits || b.passes - a.passes).slice(0, 5),
    ports: [...new Set(keep.map((p) => p.port))], filters,
    missing: keep.length ? [] : [`No passes in your log${filters.length ? ` for ${filters.join(", ")}` : ""}.`],
  };
}

const WALLEYE_WORDS = new Set(["walleye", "walleyes", "crankbait", "crankbaits", "crank", "cranks", "harness", "harnesses", "crawler", "crawlers"]);
const TYPE_WORDS: Record<string, string> = { crankbait: "crankbait", crankbaits: "crankbait", crank: "crankbait", cranks: "crankbait", harness: "crawler_harness", harnesses: "crawler_harness", crawler: "crawler_harness", crawlers: "crawler_harness", spoon: "spoon", spoons: "spoon", flasher: "attractor", flashers: "attractor", dodger: "attractor", dodgers: "attractor", fly: "fly", flies: "fly", plug: "plug", plugs: "plug", meat: "meat_rig" };
const STOP = new Set(["a", "an", "the", "for", "with", "and", "of", "in", "show", "me", "find", "any", "lure", "lures", "color", "colors", "colour", "colours", "walleye", "walleyes"]);
/** Catalog lures and colors whose maker, model or color holds every word asked for. */
export async function searchCatalog(i: z.infer<typeof LOOKUP_INPUTS.search_catalog>, rules: Ruleset, db: Queryable | null, walleyePort = false): Promise<{ hits: CatalogHit[] }> {
  const said = i.text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  const words = said.filter((w) => !STOP.has(w));
  // The walleye lures are their own list, never mixed with the salmon and trout ones: read at a walleye port, or when the words are walleye's.
  const walleye = walleyePort || i.lure_type === "crankbait" || i.lure_type === "crawler_harness" || said.some((w) => WALLEYE_WORDS.has(w));
  const lures = walleye ? rules.walleye_catalog?.lures ?? [] : rules.catalog.lures;
  const type = i.lure_type ?? words.map((w) => TYPE_WORDS[w]).find(Boolean) ?? null;
  const terms = [...words.filter((w) => !TYPE_WORDS[w]), ...(i.colors ?? []).flatMap((c) => c.toLowerCase().split(/\s+/))];
  const hits: CatalogHit[] = [];
  for (const l of lures) {
    if (l.active === false || (type && l.lure_type !== type)) continue;
    const lureText = l.name.toLowerCase();
    if (!terms.length) { hits.push({ lure_id: l.id, lure: l.name, lure_type: l.lure_type, finish_id: null, finish: null, photo: null }); continue; }
    for (const f of l.finishes) {
      if (f.active === false) continue;
      const text = `${lureText} ${f.name.toLowerCase()} ${f.base_color.toLowerCase()} ${(f.finish_types ?? []).join(" ")}`;
      if (terms.every((t) => text.includes(t.replace(/s$/, "")))) hits.push({ lure_id: l.id, lure: l.name, lure_type: l.lure_type, finish_id: f.id, finish: f.name, photo: null });
    }
    if (hits.length >= 24) break;
  }
  const top = hits.slice(0, 12);
  if (db) {
    try {
      const photos = await lurePhotos(db, top.map((h) => h.finish_id).filter((x): x is string => Boolean(x)), false);
      for (const h of top) h.photo = h.finish_id ? photos.get(h.finish_id)?.card ?? null : null;
    } catch { /* drawn instead */ }
  }
  return { hits: top };
}

/** Runs one lookup that has passed its schema. A private lookup without a sign-in is never run. */
export async function runLookup(name: LookupName, raw: unknown, ctx: LookupCtx, memo: Memo): Promise<LookupResult | null> {
  if (PRIVATE_LOOKUPS.includes(name) && !ctx.user) return null;
  const parsed = LOOKUP_INPUTS[name].safeParse(raw);
  if (!parsed.success) return null;
  switch (name) {
    case "get_conditions": { const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.get_conditions>; return { lookup: name, input, data: await conditions(input, memo, ctx) }; }
    case "get_whats_working": { const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.get_whats_working>; return { lookup: name, input, data: await whatsWorking(input, memo, ctx) }; }
    case "get_recommendation": { const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.get_recommendation>; return { lookup: name, input, data: await recommendation(input, memo) }; }
    case "explain_recommendation": { const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.explain_recommendation>; return { lookup: name, input, data: await explain(input, memo, ctx) }; }
    case "get_my_log": {
      const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.get_my_log>;
      const log = ctx.db ? await loadLogData(ctx.db, ctx.user!.id) : { passes: [] };
      return { lookup: name, input, data: summarizeLog(log.passes, input) };
    }
    case "get_season": {
      const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.get_season>;
      // A group asks for its fish; walleye is not in the charter months the app keeps.
      const group: Record<string, string[]> = { salmon: ["chinook", "coho"], trout: ["steelhead", "lake_trout", "brown_trout"] };
      const usual = ctx.db ? await charterUsual(ctx.db, { name: input.port }) : null;
      const one = input.species && !group[input.species] ? input.species : null;
      const data = seasonAnswer(usual, input.port, { species: one, month: input.month });
      if (data.available && input.species && group[input.species]) for (const m of data.months) m.species = m.species.filter((s) => group[input.species!]!.includes(s.species));
      return { lookup: name, input, data };
    }
    case "search_catalog": { const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.search_catalog>; return { lookup: name, input, data: await searchCatalog(input, await memo.rules(), ctx.db, Boolean(ctx.walleye)) }; }
    case "resolve_place_time": {
      const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.resolve_place_time>;
      const rules = await memo.rules();
      return { lookup: name, input, data: resolvePlaceTime(input.text, { ports: ctx.place?.portRows?.map((p) => p.name) ?? rules.ports.map((p) => p.name), now: ctx.now, timeZone: ctx.timeZone, current: ctx.current, home: ctx.home, ...ctx.place }) };
    }
    case "get_my_depths": {
      const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.get_my_depths>;
      return { lookup: name, input, data: summarizeDepths(ctx.db ? await listMyDepths(ctx.db, ctx.user!.id) : [], input.text) };
    }
    case "get_port_links": { const input = parsed.data as z.infer<typeof LOOKUP_INPUTS.get_port_links>; return { lookup: name, input, data: await links(input, memo, ctx) }; }
  }
}

export { portIn };
