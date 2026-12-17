/**
 * Builds a recommendation: conditions from the cache, then the rules engine.
 * The agent joins in Phase 3; everything here works without it.
 */
import { personalChanged, personalPasses, recordConflicts, withPersonal } from "./log/personal";
import { appStatsFor } from "./jobs/combined";
import { withAppAnglers } from "./app-anglers";
import type { PersonalPass } from "@recommender/engine";
import { tempBands, type TempBand } from "@/lib/temp-bands";
import { createHash } from "node:crypto";
import { z } from "zod";
import { buildSpread, evaluate, MAX_RODS, seasonFor, thresholdMap, totalRods, type EngineContext, type EngineResult, type RodRow, type Season, type SpreadLine, type Target as EngineTarget } from "@recommender/engine";
import { preferredTarget, rodInput } from "@/lib/boat";
import { defaultTarget } from "@/lib/target";
import { charterTarget, targetLine } from "@/lib/charter";
import { charterUsual } from "./charter";
import { setupTargetFor } from "@/lib/boat";
import { ICE_NOTICE, seasonLine } from "@/lib/year-round";
import { seasonReading } from "./season";
import { agentConfigured, agentModel, callModel } from "./agent/client";
import { explain, type ModelCall } from "./agent/explain";
import type { Explanation, ReportRow } from "./agent/schema";
import { evidenceFrom, judge, loadReportRows, newestReportDate, onePerReport, pausedLine, perReport, reportBreak, seasonNote, speciesFor, type NearbyRow, type Verdict } from "./reports/use";
import { templateExplanation } from "./agent/template";
import { buildConditions, loadConditions, type Conditions, type DataSource, type DayKind, type TimeOfDay } from "./conditions";
import { clockReading, type ClockReading } from "./clock";
import { confidenceFor } from "./confidence";
import type { Queryable } from "./db";
import { spreadLeads } from "./depths";
import { localDate } from "./forecast-panel";
import { latestProbe, probeMessage, type ProbeStatus } from "./log/probe";
import { lurePhotos, type LurePhoto } from "./lure-photos";
import type { Look } from "@/lib/swatch";
import { bundledRuleset, loadRuleset, rulesetForPort, type Ruleset } from "./ruleset";
import { sunTimes } from "./sun";
import { storeNames } from "./prices/shop";

export const recommendInput = z.object({
  port: z.string().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Today is always "now". Any other day takes one of the four windows and defaults to first light. */
  time_window: z.enum(["now", "first_light", "morning", "midday", "evening"]).optional(),
  /** The phone's own clock when it asked. For today it names the time window, if it agrees with the server's within a few minutes. */
  device_time: z.string().datetime({ offset: true }).optional(),
  /** Where the boat is, if the phone knows. A probe reading counts only within range of it. Never stored. */
  position: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).strict().optional(),
  /** The first quiz's windows. Still accepted. */
  time_of_day: z.enum(["before_sunrise", "early", "day", "after_sunset"]).optional(),
  /** Answers the device remembered from an earlier visit, so they are labeled "Your last answer". */
  remembered: z.array(z.enum(["clarity", "lines"])).max(2).optional(),
  /** When the remembered clarity answer was given. Past the age limit the server ignores it and asks again. */
  clarity_answered_at: z.string().datetime().optional(),
  /**
   * The fish the angler is after. Left out, Chinook. "auto": the server pre-picks (preferences, then the charter logs
   * in March to May and October, then the month; docs/TROUT-RULES.md).
   */
  target: z.enum(["chinook", "brown_trout", "lake_trout", "walleye", "auto"]).optional(),
  /**
   * The angler's chosen boat setup (docs/SETUP-FLOW-SPEC.md): its rods, and its name. Given, the spread uses only
   * these rods, one setup a rod. Left out, the default boat, as before.
   */
  rods: z.array(rodInput).max(20).refine((rows) => totalRods(rows as RodRow[]) <= MAX_RODS, `At most ${MAX_RODS} rods.`).optional(),
  boat_name: z.string().trim().min(1).max(40).optional(),
  /** The angler's preferred targets. With no target picked, the first the season offers is used. */
  preferred_targets: z.array(z.enum(["salmon", "steelhead", "brown_trout", "lake_trout"])).max(4).optional(),
  answers: z.object({
    clarity: z.enum(["clear", "stained", "murky", "unknown"]).optional(),
    sky: z.enum(["bright", "overcast", "low_light"]).optional(),
    wind: z.enum(["calm", "breezy"]).optional(),
    mode: z.enum(["offshore", "staging"]).optional(),
    break_depth_ft: z.number().min(0).max(400).optional(),
    lure_depth_ft: z.number().min(0).max(400).optional(),
    /** Where the fish are marking on the angler's sonar, in feet down. Read at a walleye port only. */
    marks_depth_ft: z.number().min(0).max(200).optional(),
    lines: z.number().int().min(1).max(12).optional(),
    /** The water the angler fishes: the near, mid or offshore sample point. */
    water_point: z.enum(["near", "mid", "off"]).optional(),
  }).strict().default({}),
}).strict();
export type RecommendInput = z.input<typeof recommendInput>;

export type QuestionField = "clarity" | "sky" | "wind" | "mode" | "depth" | "marks";

/** One condition as the Quick questions screen shows it: the value in use, where it came from, and what the data said. */
export interface Prefilled {
  field: "time_window" | "sky" | "wind" | "clarity" | "mode" | "lines" | "depth" | "water_point";
  value: string | number | null;
  source: DataSource | "Report" | "Your phone" | "Your probe" | "Your answer" | "Your last answer" | null;
  /** What the data gave before any answer. Null when no source has this value. */
  data_value: string | number | null;
  data_source: DataSource | "Your phone" | null;
}

export interface Recommendation {
  status: "ok" | "needs_input";
  /**
   * Which rules applied, the Chinook rules or the cold-water rules, with the station behind a measured average
   * and the sentence that says what decided it. The line is null in summer when there is nothing to say.
   */
  season: Season & { station: { name: string; distance_mi: number; days: number } | null; line: string | null };
  /** Standing notes in the cold season. The app cannot see ice and never says a launch is open. The owner removed the cold-water safety notice (2026-11-30). */
  notices: { ice: string | null; regulations: boolean; alerts_first: boolean };
  /** Only the questions the data could not answer. */
  questions: QuestionField[];
  engine: EngineResult;
  /** What the charter logs say about the fish shown (docs/CHARTER-MONTHS.md): why it was pre-picked, or a fish they caught more of. */
  target_line?: string | null;
  /** The boat the spread is for: the angler's named setup, or the default boat ("Default", with no rods named). */
  boat: { name: string; default: boolean; rods: number | null };
  /** Each setup on one of the angler's rods, with the depth that rod runs it at. Null with the default boat. */
  spread: SpreadLine[] | null;
  conditions: Conditions;
  /** The break depth the rules read, in feet: the angler's probe or answer, or a DNR report. Undefined in older stored answers. */
  break_ft?: number | null;
  /** 0 to 5: where the depth came from, after the angler's answers are counted. */
  temp_source_level: number | "1m";
  /** Warm, target and cold water by depth, when a measured profile (probe or buoy) set the depth. Null otherwise: nothing is drawn from a model or a default. */
  temp_bands: TempBand[] | null;
  /** Where each input came from, for the result screen. */
  /** Which day this is and what kind of data it has. */
  day: { is_today: boolean; kind: DayKind; time_window: TimeOfDay | null; days_to_trip: number; updated_at: string | null;
    /** When the app last checked its sources (the cache refresh), and when the readings shown were taken (docs/MOBILE-POLISH.md, 1). */
    checked_at: string | null; readings_at: string | null };
  /** Every condition in use, with its source. */
  prefilled: Prefilled[];
  /** The signed-in angler's newest probe reading and whether it set the depth. Null for anyone else, and when there is none. */
  probe: ProbeStatus | null;
  /**
   * The signed-in angler's pinned notes for this port and for the lures in the spread: their own
   * words, shown back to them. They are read after the setup is worked out and change nothing in it.
   */
  notes: AnglerNote[];
  /** Today only: what the clock said when this was worked out, and when the window next changes. */
  clock: ClockReading | null;
  sources: { sky: "forecast" | "you" | "time of day" | null; wind: "forecast" | "buoy" | "you" | null; depth: string; depth_kind: "probe" | "buoy" | "model" | "report" | "break" | "lure" | "marks" | "default" | "cold" | null };
  /** Michigan DNR report rows from the last 21 days, this port's and its neighbors', one per report, each with its verdict. */
  reports: (ReportRow & { verdict: Verdict; distance_mi: number })[];
  /** Set when the newest report stored is too old to use: the sentence that says so, and what that last report held for this port, if anything. It never drives the setup. */
  reports_paused: { last_date: string; line: string; note: string | null } | null;
  /** False for a date the reports say nothing about: the past, or beyond the forecast horizon. */
  reports_apply: boolean;
  /** The values the engine ran on, for the chips on the result screen. */
  inputs: { sky: "bright" | "overcast" | "low_light" | null; wind_calm: boolean | null; clarity: "clear" | "stained" | "murky" | "unknown" | null };
  /** What the catalog says about each finish in the spread, by finish id. */
  /** Per colorway shown, lure or attractor: its badges, what it looks like, and its photo where one may be shown. */
  traits: Record<string, { glow: boolean; uv: boolean; house_brand: boolean; look: Look; photo: LurePhoto | null; /** The lure's model and maker apart, when the catalog has them (docs/HOME-POLISH.md, 7). */ lure_model?: string | null; lure_maker?: string | null }>;
  confidence: "low" | "medium" | "high";
  confidence_reason: string;
  ruleset_source: Ruleset["source"];
  recommendation_id: string | null;
  /** Reasons and summary. Templated here; POST /api/explain swaps in the agent's version. */
  explanation: Explanation;
  /** True when an agent explanation can be requested for this result. */
  agent_available: boolean;
}

export interface AnglerNote { id: string; subject_type: "port" | "lure"; subject: string; body: string; written_at: string }

/** The angler's pinned notes on this port and on any lure or attractor in the spread, newest first. Untrusted text: displayed, never interpreted. */
async function pinnedNotes(q: Queryable, userId: string, port: { id: string; name: string }, engine: EngineResult): Promise<AnglerNote[]> {
  const names = new Map<string, string>();
  for (const s of engine.setups) { names.set(s.lure_id, s.lure_name); if (s.attractor_id && s.attractor_name) names.set(s.attractor_id, s.attractor_name); }
  const { rows } = await q.query(
    `select id, subject_type, subject_id, body, created_at from public.notes
     where user_id = $1 and pinned and ((subject_type = 'port' and subject_id = $2) or (subject_type = 'lure' and subject_id = any($3::uuid[])))
     order by (subject_type = 'port') desc, created_at desc limit 20`,
    [userId, port.id, [...names.keys()].filter((k) => /^[0-9a-f-]{36}$/i.test(k))]);
  return rows.map((r) => ({ id: r.id, subject_type: r.subject_type, subject: r.subject_type === "port" ? port.name : names.get(r.subject_id) ?? "A lure", body: r.body, written_at: new Date(r.created_at).toISOString() }));
}

/** Same port, date, hour and answers give the same key, so an explanation is reused for 30 minutes. */
export function cacheKey(input: RecommendInput, now: Date, userId?: string | null): string {
  const a = input.answers ?? {};
  const answers = Object.fromEntries(Object.entries(a).sort(([x], [y]) => x.localeCompare(y)));
  return createHash("sha256").update(JSON.stringify([input.port.toLowerCase(), input.date, input.time_window ?? input.time_of_day ?? null, answers, input.target ?? "chinook", input.rods ?? null, input.preferred_targets ?? null, now.toISOString().slice(0, 13), ...(userId ? [userId] : [])])).digest("hex").slice(0, 32);
}

export class UnknownPortError extends Error {}

export async function recommend(raw: RecommendInput, deps: { db: Queryable | null; now: Date; store?: boolean; user?: { id: string } | null; ruleset?: Ruleset }): Promise<Recommendation> {
  const input = recommendInput.parse(raw);
  // A caller that plans for many ports at once (the lake map) reads the rules and the catalog once and passes them in.
  const all = deps.ruleset ?? (deps.db ? await loadRuleset(deps.db) : bundledRuleset());
  const port = all.ports.find((p) => p.id === input.port || p.name.toLowerCase() === input.port.toLowerCase());
  if (!port) throw new UnknownPortError(`Unknown port: ${input.port}`);
  // Thresholds are the port's own: its basin's value, else its lake's, else the default (docs/LAKES-WALLEYE-SPEC.md, 8).
  // The port decides the fish (docs/LAKES-WALLEYE-SPEC.md, 3): a walleye port runs the walleye rules on walleye lures,
  // whatever target the request names, and no other port can ask for them.
  const walleye = setupTargetFor(port.target_species ?? null) === "walleye";
  // "auto" asks the server to pre-pick: the angler's preferred targets, then the charter logs in a shoulder month, then the month.
  const auto = input.target === "auto";
  const asked = input.target === "walleye" || input.target === "auto" ? undefined : input.target;
  const prefs = input.preferred_targets ?? [];
  const month = Number(input.date.slice(5, 7));
  // The charter logs are read only for a screen that shows the fish (it names a target or preferences); jobs that loop over ports skip it.
  const usual = !walleye && deps.db && port.id && (input.target || prefs.length) ? await charterUsual(deps.db, { id: port.id }) : null;
  const monthFish = charterTarget(usual, month, defaultTarget(input.date));
  const early = asked ?? (auto && !prefs.length ? monthFish : undefined);
  const ruleset = rulesetForPort(all, port, walleye ? "walleye" : early ?? "chinook");
  const a = { ...input.answers };
  // A remembered clarity answer is offered again only while it is recent. Water clears and muddies in days.
  if (a.clarity && input.remembered?.includes("clarity")) {
    const maxDays = Number(ruleset.thresholds.find((t) => t.name === "clarity_answer_max_age_days")?.value ?? 3);
    const age = input.clarity_answered_at ? (deps.now.getTime() - new Date(input.clarity_answered_at).getTime()) / 86_400_000 : Infinity;
    if (age > maxDays) delete a.clarity;
  }

  // The time is never asked. Today it is read from the clock; any other day starts at first light until the angler picks a window.
  const limit = (name: string, fallback: number) => { const v = Number(ruleset.thresholds.find((t) => t.name === name)?.value); return Number.isFinite(v) ? v : fallback; };
  const todayAtPort = localDate(deps.now, port.time_zone ?? "America/Detroit") === input.date;
  const clock = todayAtPort ? clockReading(sunTimes(input.date, port.lat, port.lon), deps.now, input.device_time ? new Date(input.device_time) : null, {
    lowLightMinutes: limit("low_light_minutes", 45), firstLightEndH: limit("first_light_end_h", 1.5), middayStartH: limit("midday_start_h", 4),
    eveningStartH: limit("evening_start_h", 2.5), maxSkewMinutes: limit("clock_max_skew_minutes", 10),
  }) : null;
  const picked = input.time_window && input.time_window !== "now" ? input.time_window : input.time_of_day;
  // In the dark before sunrise the angler is planning the morning, so today's first light is used.
  const window: TimeOfDay = picked ?? clock?.use ?? "now";
  let conditions = deps.db && port.id
    ? await loadConditions(deps.db, port, input.date, window, deps.now, ruleset.thresholds, a.water_point)
    : buildConditions({ port, date: input.date, timeOfDay: window, now: deps.now, observations: [], forecasts: [], thresholds: ruleset.thresholds, connected: false });
  // Which rules apply is decided on the surface temperature: a station's average over the last days, then the lake model, then the calendar.
  const reading = await seasonReading(deps.db, port.id, conditions, deps.now, { days: limit("cold_season_avg_days", 7), minDays: limit("cold_season_min_days", 4), maxMiles: limit("station_max_miles", 25) });
  const season = seasonFor(input.date, reading.temp, thresholdMap(ruleset.thresholds));
  // A trout target runs that species' rules (docs/TROUT-RULES.md). Offshore or staging is a Chinook question, so it is not asked.
  // With no target picked, the angler's preferred targets choose among the season's fish; none offered, the pre-picked fish.
  const target: EngineTarget = walleye ? "walleye" : early ?? (prefs.length ? preferredTarget(season.targets, prefs) ?? monthFish : "chinook");
  // "trout" here means any fish with its own rule set, run by this month's rules and not by the Chinook season.
  const trout = target !== "chinook";
  // The angler's rods: as many lines as rods.
  const rods = (input.rods ?? []) as RodRow[];
  const rodCount = totalRods(rods);
  // C01: in cold water the water fished is the model's near point, unless the angler chose another.
  const coldPoint = season.cold && !a.water_point && conditions.model !== null;
  if (coldPoint && deps.db && port.id && conditions.model!.point !== "near") conditions = await loadConditions(deps.db, port, input.date, window, deps.now, ruleset.thresholds, "near");

  // The angler's answer always wins: they are looking at the sky and the water.
  const sky = a.sky ?? conditions.sky ?? undefined;
  const windCalm = a.wind ? a.wind === "calm" : conditions.wind_calm ?? undefined;
  // Level 0: the signed-in angler's own probe reading, today only, while it is fresh and near the boat.
  // A break depth typed for this request is newer still, so it wins.
  const found = deps.db && deps.user && conditions.is_today
    ? await latestProbe(deps.db, deps.user.id, deps.now, { maxAgeHours: limit("probe_max_age_h", 3), maxMiles: limit("probe_max_miles", 5) }, input.position ?? null)
    : null;
  const probe = found?.used && a.break_depth_ft === undefined && a.lure_depth_ft === undefined ? found : null;
  const unused = found && !found.used ? probeMessage(found) : null;
  if (unused) conditions.messages.push(unused);
  // A break depth the angler gives beats the model and a surface reading, but not a buoy's measured profile.
  const useAnglerBreak = conditions.temp_source_level !== 1 && a.break_depth_ft !== undefined;
  // Recent DNR reports speak for today and the days just ahead, not for a date months off or in the past.
  const reportsApply = conditions.day_kind === "today" || conditions.day_kind === "forecast";
  // Which report lines count follows the period's targets: Chinook and unnamed salmon from boats in the Chinook season;
  // brown trout, steelhead, lake trout and coho from the lake, a pier or the harbor in the cold season.
  // With a trout target, that fish's lines count, and unnamed trout; brown trout are found from shore as well.
  const reportSpecies = walleye ? ["walleye"] : trout ? [target, "trout"] : speciesFor(season), reportMaxDays = limit("report_max_age_days", 21), reportMiles = limit("report_neighbor_miles", 30);
  const nearby = deps.db && reportsApply ? await loadReportRows(deps.db, port, deps.now, reportMaxDays, reportMiles, { species: reportSpecies, shore: season.cold || target === "brown_trout" }) : [];
  // No report recent enough anywhere: the DNR has paused, or the app has not read one. The last one is shown with its date and drives nothing.
  let paused: Recommendation["reports_paused"] = null;
  if (deps.db && reportsApply && port.id) {
    const newest = await newestReportDate(deps.db, deps.now);
    if (newest && (deps.now.getTime() - new Date(`${newest}T12:00:00Z`).getTime()) / 86_400_000 > reportMaxDays) {
      const last: NearbyRow | undefined = perReport(await loadReportRows(deps.db, port, deps.now, reportMaxDays, reportMiles, { species: reportSpecies, shore: season.cold || target === "brown_trout", on: newest }), reportSpecies)[0];
      paused = { last_date: newest, line: pausedLine(newest, season.cold), note: last ? `${last.port}: ${seasonNote(last)}` : null };
    }
  }
  // Level 3: a temperature break stated in a recent report, used when no profile and no answer gives one.
  const fromReport = !season.cold && !probe && !useAnglerBreak && (conditions.temp_source_level === 2 || conditions.temp_source_level === 5) ? reportBreak(nearby) : null;
  const level = probe ? 0 : conditions.temp_source_level === 1 ? 1 : useAnglerBreak ? 4 : fromReport ? 3 : conditions.temp_source_level;
  const modeled = level === "1m" ? conditions.model : null;
  const modelPoint = conditions.model?.points.find((p) => p.label === conditions.model!.point) ?? null;
  // In August the water fished settles offshore or staging, when the model gives its depth. Otherwise it is asked.
  const stagingMaxFt = Number(ruleset.thresholds.find((t) => t.name === "staging_water_max_ft")?.value ?? 70);
  const modeFromWater = month === 8 && !trout && !a.mode && modelPoint ? (modelPoint.water_depth_ft <= stagingMaxFt ? "staging" as const : "offshore" as const) : undefined;

  const context: EngineContext = {
    date: input.date, shore: port.shore, temp_source_level: level as EngineContext["temp_source_level"],
    ...(probe ? (probe.profile && probe.profile.length >= 3 ? { temp_profile: [...probe.profile].sort((x, y) => x.depth_ft - y.depth_ft) } : {})
      : conditions.temp_profile && !useAnglerBreak ? { temp_profile: conditions.temp_profile } : {}),
    ...(modeled && modelPoint ? { profile_resolution_ft: modelPoint.layer_ft } : {}),
    // The model shows an upwelling directly. The wind rule is the fallback when it has nothing to compare.
    ...(modeled && modeled.upwelling !== null ? { upwelling_likely: modeled.upwelling } : {}),
    ...(probe ? { break_depth_ft: probe.break_depth_ft! } : useAnglerBreak ? { break_depth_ft: a.break_depth_ft } : fromReport ? { break_depth_ft: fromReport.break_depth_ft! } : {}),
    ...(a.lure_depth_ft !== undefined ? { lure_depth_ft: a.lure_depth_ft } : {}),
    ...(conditions.wind_history.length ? { wind_history: conditions.wind_history } : {}),
    ...(sky ? { sky } : {}), ...(windCalm !== undefined ? { wind_calm: windCalm } : {}),
    ...(a.clarity ? { clarity: a.clarity } : {}),
    ...(conditions.light_period ? { light_period: conditions.light_period } : {}),
    ...(conditions.hours_after_sunrise !== null ? { hours_after_sunrise: conditions.hours_after_sunrise } : {}),
    ...(a.mode && month === 8 ? { mode: a.mode } : modeFromWater ? { mode: modeFromWater } : {}),
    ...(rodCount ? { lines_available: Math.min(rodCount, MAX_RODS) } : a.lines ? { lines_available: a.lines } : {}),
    ...(reading.temp ? { season_temp: reading.temp } : {}),
    // The cold-water depth rule for late fall reads the depth of the water fished.
    ...(season.cold && modelPoint ? { water_depth_ft: modelPoint.water_depth_ft } : {}),
    ...(trout ? { target } : {}),
    // What the walleye rules read: the lake and basin they are held to, the sonar marks, and a trip after sunset.
    ...(walleye ? { ...(port.lake ? { lake: port.lake } : {}), ...(port.basin ? { basin: port.basin } : {}), ...(a.marks_depth_ft !== undefined ? { marks_depth_ft: a.marks_depth_ft } : {}), night_trip: conditions.light_period === "after_sunset" } : {}),
  };
  // The signed-in angler's own passes near here around this time of year. With them, the engine's last stage can
  // re-order what the rules allow. They are read for this angler alone and are never stored with the recommendation.
  let own: PersonalPass[] | null = null;
  if (deps.db && deps.user && port.id) {
    try { own = await personalPasses(deps.db, deps.user.id, port.id, input.date, limit("report_neighbor_miles", 30)); } catch (err) { console.error("the angler's passes could not be read; the rules stand alone", err); }
  }
  const withOwn: EngineContext = own?.length ? { ...context, personal_passes: own } : context;
  let engine = evaluate(withOwn, ruleset.rules, ruleset.thresholds, ruleset.catalog);
  // Combined figures from anglers who said yes break ties the rules leave in color. They are chosen by the setup's
  // own depth, so the rules run first; the figures cannot move the depth, and the second run keeps it (tested).
  if (deps.db && engine.status === "ok" && engine.depth_ft) {
    try {
      const app_stats = await appStatsFor(deps.db, { month, depth_ft: (engine.depth_ft.min + engine.depth_ft.max) / 2, sky: context.sky ?? null, clarity: context.clarity ?? null, temp_f: context.lure_temp_f ?? null });
      if (app_stats.length) engine = evaluate({ ...withOwn, app_stats }, ruleset.rules, ruleset.thresholds, ruleset.catalog);
    } catch (err) { console.error("combined figures could not be read; the rules stand alone", err); }
  }
  if (deps.db && deps.user && port.id && engine.personal?.conflicts.length && deps.store !== false) await recordConflicts(deps.db, deps.user.id, port.id, engine);

  // Clarity is asked only when it would change the spread: the engine is run once per answer and compared.
  const spreadOf = (e: EngineResult) => JSON.stringify(e.setups.map((x) => [x.lure_id, x.finish_id, x.attractor_finish_id]));
  const clarityMatters = !a.clarity && engine.status === "ok" &&
    new Set((["clear", "stained", "murky", "unknown"] as const).map((clarity) => spreadOf(evaluate({ ...context, clarity }, ruleset.rules, ruleset.thresholds, ruleset.catalog)))).size > 1;

  const questions: QuestionField[] = [];
  if (!a.clarity && (clarityMatters || engine.status !== "ok")) questions.push("clarity");
  // Asked only when no source supplied them.
  if (!sky) questions.push("sky");
  if (windCalm === undefined) questions.push("wind");
  if (month === 8 && !trout && !a.mode && !modeFromWater) questions.push("mode");
  if (engine.status === "needs_input") questions.push(engine.question?.field === "marks_depth_ft" ? "marks" : "depth");
  const status = questions.length ? "needs_input" : "ok";
  // In cold water the depth is the cold-water rules' own, whatever the buoys and the model say about a break.
  const coldDepth = engine.season.cold && !trout && engine.depth_source !== "angler";
  // A trout rule's depth is its own, from reports and articles, unless it reads the temperature (B12).
  // A walleye depth read from the angler's sonar marks is their own answer.
  const marksDepth = walleye && a.marks_depth_ft !== undefined && engine.depth_source !== null && engine.depth_source !== "angler";
  const troutDepth = trout && !marksDepth && engine.depth_source !== null && engine.depth_source !== "angler" && engine.depth_source !== "B12";

  // Confidence is computed here, in code. The agent only ever writes the reason.
  const ageHours = conditions.age_minutes === null ? null : conditions.age_minutes / 60;
  const threshold = (name: string, fallback: number) => Number(ruleset.thresholds.find((t) => t.name === name)?.value ?? fallback);
  const freshHours = threshold("obs_fresh_hours", 3), staleHours = threshold("obs_stale_hours", 6);
  // A lure depth the angler typed is their answer, level 4 on the ladder, whatever the buoys say.
  const confidenceLevel = engine.depth_source === "angler" || marksDepth ? 4 : coldDepth || troutDepth ? 5 : (level as 0 | 1 | "1m" | 2 | 3 | 4 | 5);
  // Whether a report agrees or conflicts is worked out in code. The angler's log joins in Phase 5b.
  const reports = (engine.season.cold || trout ? perReport(nearby, reportSpecies) : onePerReport(nearby)).map((r) => ({ ...r, verdict: judge(r, engine) }));
  const evidence = evidenceFrom(reports), judged = reports.find((r) => r.verdict !== null);
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  const reportLine = judged ? (judged.verdict === "agrees" ? ` The ${day(judged.report_date)} Michigan DNR report for ${judged.port} agrees.` : ` The ${day(judged.report_date)} Michigan DNR report for ${judged.port} had fish at a different depth.`) : "";
  const noReport = judged ? "" : " No recent fishing report to check it against.";
  const confidence = confidenceFor({ level: confidenceLevel, ageHours: probe ? probe.minutes_ago / 60 : ageHours, freshHours, staleHours, dayKind: conditions.day_kind, evidence });
  const old = ageHours !== null && ageHours > freshHours ? `, read ${Math.round(ageHours)} hours ago` : "";
  const confidence_reason =
    (engine.depth_source === "angler" ? "Depth is the lure depth you gave, not a measurement."
    : marksDepth ? "Depth comes from the marks on your sonar."
    : coldDepth ? "Depth comes from the cold-water rules, which rest on captains' articles and not on a measurement."
    : troutDepth ? `Depth comes from the ${target === "walleye" ? "walleye" : target === "lake_trout" ? "lake trout" : "brown trout"} rules, which rest on fishing reports and articles and not on a measurement.`
    : level === 0 ? `Depth comes from your own probe reading, taken ${probe!.minutes_ago} minute${probe!.minutes_ago === 1 ? "" : "s"} ago.`
    : level === 4 ? `Depth comes from your break depth. ${conditions.messages[0] ?? ""}`.trim()
    : level === 3 ? `Depth comes from the temperature break in the ${day(fromReport!.report_date)} Michigan DNR report for ${fromReport!.port}, not a measurement taken today.`
    : level === 5 ? conditions.messages[0] ?? "Results use month defaults."
    : level === "1m" ? (conditions.model!.is_forecast ? "Depth comes from NOAA's lake model forecast for this time. It is modeled, not measured." : `Depth comes from NOAA's lake model, run ${Math.round(conditions.model!.age_hours)} hours ago. It is modeled, not measured.`)
    : level === 1 ? `Depth comes from a buoy's temperature profile${old}.${confidence === "high" ? "" : noReport}`
    : `A buoy gives the surface temperature only${old}.${noReport}`) + reportLine;

  // Every condition in use, with where it came from. An answer that differs from the data is an override.
  const windValue = windCalm === undefined ? null : windCalm ? "calm" : "breezy";
  const dataWind = conditions.wind_calm === null ? null : conditions.wind_calm ? "calm" : "breezy";
  const remembered = (f: "clarity" | "lines") => (input.remembered?.includes(f) ? "Your last answer" as const : "Your answer" as const);
  const answered = <T,>(answer: T | undefined, data: T | null, dataSource: DataSource | null) => (answer !== undefined && answer !== data ? "Your answer" as const : dataSource);
  const depthKind = engine.depth_source === "angler" ? "lure" : marksDepth ? "marks" : coldDepth || troutDepth ? "cold" : engine.depth_source === "R05" || engine.depth_source === "B12" ? (level === 0 ? "probe" : level === 1 ? "buoy" : level === "1m" ? "model" : level === 3 ? "report" : "break") : engine.depth_source ? "default" : null;
  // The one default the engine itself reads, so the "Default" label and the spread can never disagree.
  const defaultLines = threshold("default_lines", 4);
  const prefilled: Prefilled[] = [
    // Today the clock names the window. "dark" before sunrise reads as first light, which is what was worked out.
    { field: "time_window", value: picked ?? (clock ? (clock.use === "first_light" ? "first_light" : clock.window) : conditions.time_window),
      source: picked ? "Your answer" : clock ? clock.source : "Default",
      data_value: clock ? (clock.use === "first_light" ? "first_light" : clock.window) : conditions.is_today ? "now" : "first_light", data_source: clock ? clock.source : "Default" },
    { field: "sky", value: sky ?? null, source: answered(a.sky, conditions.sky ?? null, conditions.sky_source), data_value: conditions.sky ?? null, data_source: conditions.sky_source },
    { field: "wind", value: windValue, source: answered(a.wind, dataWind, conditions.wind_source), data_value: dataWind, data_source: conditions.wind_source },
    { field: "clarity", value: a.clarity ?? null, source: a.clarity ? remembered("clarity") : null, data_value: null, data_source: null },
    ...(engine.mode ? [{ field: "mode" as const, value: engine.mode, source: a.mode && month === 8 && !trout ? "Your answer" as const : "Default" as const, data_value: month === 8 ? null : engine.mode, data_source: month === 8 ? null : "Default" as const }] : []),
    { field: "lines", value: a.lines ?? defaultLines, source: a.lines && a.lines !== defaultLines ? remembered("lines") : "Default", data_value: defaultLines, data_source: "Default" },
    { field: "depth", value: engine.depth_ft ? `${engine.depth_ft.min} to ${engine.depth_ft.max} ft down` : null, source: depthKind === "probe" ? "Your probe" : depthKind === "buoy" ? "Measured" : depthKind === "model" ? "Modeled" : depthKind === "report" ? "Report" : depthKind === "default" || depthKind === "cold" ? "Default" : depthKind ? "Your answer" : null, data_value: null, data_source: null },
    // The water fished: one of the model's three sample points. Shown only when the model has them.
    ...(conditions.model ? [{ field: "water_point" as const, value: conditions.model.point, source: a.water_point && a.water_point !== (coldPoint ? "near" : "mid") ? "Your answer" as const : "Default" as const, data_value: coldPoint ? "near" : "mid", data_source: "Default" as const }] : []),
  ];
  const overrides = prefilled.filter((p) => p.source === "Your answer" && p.data_value !== null && p.data_value !== p.value)
    .map((p) => ({ field: p.field, answer: p.value, replaced: p.data_value, replaced_source: p.data_source }));
  const updated = [conditions.observations_at, conditions.forecast_panel.fetched_at].filter((t): t is string => Boolean(t)).sort().at(-1) ?? null;

  // What each recommended colorway, and each attractor's, looks like: a photo where one may be shown, and always enough to draw a swatch.
  const finishOf = (lureId: string | null, finishId: string | null) => ruleset.catalog.lures.find((l) => l.id === lureId)?.finishes.find((f) => f.id === finishId) ?? null;
  const shown = engine.setups.flatMap((x) => [{ lure: x.lure_id, finish: x.finish_id }, ...(x.attractor_finish_id ? [{ lure: x.attractor_id, finish: x.attractor_finish_id }] : [])]);
  let photos = new Map<string, LurePhoto>();
  if (deps.db && port.id && shown.length) {
    try { photos = await lurePhotos(deps.db, shown.map((x) => x.finish), limit("show_unverified_photos", 1) !== 0); } catch (err) { console.error("lure photos could not be read; swatches are drawn instead", err); }
  }
  const traits: Recommendation["traits"] = Object.fromEntries(shown.map((x) => {
    const lure = ruleset.catalog.lures.find((l) => l.id === x.lure), finish = finishOf(x.lure, x.finish);
    return [x.finish, {
      glow: Boolean(finish?.finish_types.includes("glow")), uv: Boolean(finish?.finish_types.includes("uv")), house_brand: Boolean(lure?.is_house_brand),
      look: { base_color: finish?.color_family ?? null, secondary_color: finish?.secondary_color ?? null, marking: finish?.marking ?? null, finish_types: finish?.finish_types ?? [] },
      photo: photos.get(x.finish) ?? null,
      lure_model: (x.lure && ruleset.lure_parts?.[x.lure]?.model) || null, lure_maker: (x.lure && ruleset.lure_parts?.[x.lure]?.maker) || null,
    }];
  }));

  let recommendation_id: string | null = null;
  if (deps.db && port.id && status === "ok" && deps.store !== false) {
    const { rows } = await deps.db.query(
      `insert into public.recommendations (port_id, requested_for, cache_key, context, engine_output, temp_source_level, confidence, used_fallback, user_id)
       values ($1, $2, $3, $4, $5, $6, $7, true, $8) returning id`,
      // A result that used the angler's own reading is theirs: it is keyed to them and never served to anyone else.
      [port.id, input.date, cacheKey(input, deps.now, probe || personalChanged(engine) ? deps.user!.id : null), JSON.stringify({ input: { ...input, position: undefined }, context, overrides, conditions: { ...conditions, readings: undefined } }), JSON.stringify(engine), String(level), confidence, probe ? deps.user!.id : null],
    );
    recommendation_id = rows[0].id;
  }

  // Warm, target and cold water by depth, for the bar on each setup. Only from a measured profile that set the depth: a probe's or a buoy's.
  const bandRange = ruleset.thresholds.find((t) => t.name === "temp_band_f")?.value;
  const temp_bands = depthKind === "probe" || depthKind === "buoy"
    ? tempBands(context.temp_profile, bandRange !== null && typeof bandRange === "object" && "min" in bandRange && "max" in bandRange ? { min: Number(bandRange.min), max: Number(bandRange.max) } : { min: NaN, max: NaN })
    : null;

  const md = (name: string, fallback: number) => limit(name, fallback);
  const coldLine = md("cold_season_max_f", 50);
  const winterMonth = month === 12 || month <= 3;
  // A walleye spread says how each line gets down, and takes its leads from the angler's own depths (docs/LAKES-WALLEYE-SPEC.md, 7).
  const built = rodCount && status === "ok" && engine.setups.length ? buildSpread(engine.setups, rods, thresholdMap(ruleset.thresholds), walleye ? "walleye" : "salmon_trout") : null;
  const spread = built && walleye ? (deps.db && deps.user ? await spreadLeads(deps.db, deps.user.id, built, engine.setups) : built.map((l) => ({ ...l, lead: null }))) : built;
  return {
    target_line: walleye || target === "walleye" ? null : targetLine(usual, month, target),
    season: {
      ...engine.season, station: reading.station,
      // A trout target's rules apply because the angler picked that fish, whatever the water's temperature.
      line: walleye ? "Walleye rules apply, because this is a walleye port." : trout ? `${engine.season.targets[0]} rules apply, because the target is ${engine.season.targets[0]!.toLowerCase()}.` : seasonLine(engine.season, reading.station, { max_f: coldLine, days: reading.window_days, start: md("cold_season_start", 1101), end: md("cold_season_end", 415), guard_start: md("summer_guard_start", 601), guard_end: md("summer_guard_end", 930) }),
    },
    notices: {
      ice: engine.season.cold && winterMonth ? ICE_NOTICE : null,
      // Trout have their own seasons and limits, so the regulations link shows with a trout target too.
      // A walleye port links to its own agency from Check current limits (docs/LAKES-WALLEYE-SPEC.md, 9).
      regulations: (engine.season.cold || trout) && !walleye, alerts_first: engine.season.cold,
    },
    status, questions, engine, conditions, break_ft: context.break_depth_ft ?? null, temp_source_level: level, temp_bands,
    boat: rodCount ? { name: input.boat_name ?? "My rods", default: false, rods: rodCount } : { name: "Default", default: true, rods: null },
    spread,
    day: { is_today: conditions.is_today, kind: conditions.day_kind, time_window: conditions.time_window, days_to_trip: conditions.days_to_trip, updated_at: updated,
      checked_at: conditions.forecast_panel.fetched_at ?? updated, readings_at: conditions.observations_at },
    prefilled, clock, probe: found,
    notes: deps.db && deps.user && port.id ? await pinnedNotes(deps.db, deps.user.id, { id: port.id, name: port.name }, engine) : [],
    sources: {
      sky: a.sky ? "you" : conditions.sky === "low_light" ? "time of day" : conditions.sky ? "forecast" : null,
      wind: a.wind ? "you" : conditions.wind_source === "Measured" ? "buoy" : conditions.wind_calm !== null ? "forecast" : null,
      depth_kind: depthKind,
      depth: engine.depth_source === "angler" ? "the lure depth you gave" : marksDepth ? "your sonar marks" : coldDepth ? "the cold-water rules" : engine.depth_source === "R05" ? (level === 0 ? "your own probe reading" : level === 1 ? `the ${conditions.temp_station?.name} temperature profile` : level === "1m" ? "NOAA's lake model" : level === 3 ? `the ${day(fromReport!.report_date)} Michigan DNR report` : "your break depth") : engine.depth_source ? "month defaults" : "nothing yet",
    },
    inputs: { sky: sky ?? null, wind_calm: windCalm ?? null, clarity: a.clarity ?? null },
    traits,
    confidence, confidence_reason, ruleset_source: ruleset.source, recommendation_id,
    reports, reports_apply: reportsApply, reports_paused: paused,
    explanation: withAppAnglers(withPersonal(templateExplanation(engine, conditions, confidence_reason, reports), engine), engine),
    agent_available: status === "ok" && engine.setups.length > 0 && agentConfigured(),
  };
}

const explainInput = recommendInput.extend({ recommendation_id: z.string().uuid().optional() });
export { explainInput };

/**
 * The agent's explanation for a recommendation. The recommendation is rebuilt
 * here from the same inputs: nothing the browser sends is trusted as engine output.
 * Always answers: with the agent's words when they pass the checks, else the templates.
 */
export async function explainRecommendation(
  raw: z.input<typeof explainInput>,
  deps: { db: Queryable | null; now: Date; call?: ModelCall | null; model?: string | null; user?: { id: string } | null },
): Promise<{ explanation: Explanation; cached: boolean; attempts: number; rejections: string[][] }> {
  const { recommendation_id, ...input } = explainInput.parse(raw);
  const rec = await recommend(input, { db: deps.db, now: deps.now, store: false, user: deps.user });
  const call = deps.call === undefined ? (agentConfigured() ? callModel : null) : deps.call;
  const model = deps.model === undefined ? (agentConfigured() ? agentModel() : null) : deps.model;
  if (rec.status !== "ok" || !call) return { explanation: rec.explanation, cached: false, attempts: 0, rejections: [] };

  const ownReading = rec.temp_source_level === 0;
  // A result the angler's own reading or own log shaped is theirs alone: its words are never shared from the cache.
  const key = cacheKey(input, deps.now, ownReading || personalChanged(rec.engine) ? deps.user!.id : null);
  if (deps.db) {
    const hit = await deps.db.query(
      `select agent_output from public.recommendations
       where cache_key = $1 and agent_output is not null and not used_fallback and created_at > $2
       order by created_at desc limit 1`,
      [key, new Date(deps.now.getTime() - 30 * 60_000)],
    );
    if (hit.rows[0]) return { explanation: withAppAnglers(withPersonal(hit.rows[0].agent_output as Explanation, rec.engine), rec.engine), cached: true, attempts: 0, rejections: [] };
  }

  // The agent gets no price and no store. Its checks get the stores' names only to reject a reason that names one.
  const stores = deps.db ? await storeNames(deps.db).catch(() => []) : [];
  const result = await explain(
    { stores, port: rec.conditions.port.name, date: input.date, engine: rec.engine, conditions: rec.conditions, confidence: rec.confidence, confidenceReason: rec.confidence_reason, depthSource: rec.sources.depth, reports: rec.reports, ownReading },
    { call, model },
  );
  const fromAgent = result.explanation.source === "agent";
  if (deps.db && recommendation_id) {
    await deps.db.query(
      `update public.recommendations
       set agent_output = $2, used_fallback = $3, model = $4, prompt_version = $5, latency_ms = $6
       where id = $1 and cache_key = $7`,
      [recommendation_id, fromAgent ? JSON.stringify(result.explanation) : null, !fromAgent, model, result.explanation.prompt_version, result.latency_ms, key],
    );
  }
  // Why answers were rejected is returned for diagnosis. It holds check messages only, never the model's text.
  // The Your log reasons are the engine's, attached after the model's words were checked and stored.
  return { explanation: withAppAnglers(withPersonal(result.explanation, rec.engine), rec.engine), cached: false, attempts: result.attempts, rejections: result.rejections };
}
