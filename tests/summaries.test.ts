/**
 * The conditions brief and the reports digest (docs/AI-SUMMARIES.md): the facts built in code, the
 * server-side checks on what the model wrote, and the templates shown when it fails.
 */
import { describe, expect, it } from "vitest";
import { checkBrief, checkDigest } from "../src/server/summaries/checks";
import { briefFacts, digestFacts, surfaceChangeFrom, type BriefFacts, type DigestFacts } from "../src/server/summaries/facts";
import type { BriefOutput } from "../src/server/summaries/schema";
import { templateBrief, templateDigest } from "../src/server/summaries/template";

const NOW = new Date("2026-11-30T14:40:00Z");

/** A brief's facts as the route builds them, with whatever a test changes. */
function facts(over: Partial<BriefFacts> = {}): BriefFacts {
  return {
    port: "Muskegon", date: "2026-11-30", day_kind: "today", place: "setup",
    readings_at: "2026-11-30T14:20:00.000Z", reading_age_hours: 0, readings_old: false,
    surface: { temp_f: 44, source: "measured", change_24h_f: -2, change_7d_f: -6 },
    break: { min_ft: 39, max_ft: 42, temp_f: 41, source_level: "1m", modeled: true },
    wind_now: { from: "north-northwest", speed_mph: 14 },
    wind_run: { from: "north", hours: 60, of_hours: 72 },
    waves_ft: 3,
    sky: "overcast", clarity: "clear", upwelling: true,
    season: { cold: true, mode: "nearshore", targets: ["Brown trout"], rules: "Brown trout rules" },
    fired_rules: [{ code: "B10", says: "Brown trout are a near-shore fish in cold water, so lures run in the top of the water.", tag: "lore" }, { code: "B05", says: "In low light, black and gold give brown trout a clear outline.", tag: "lore" }],
    model_run_at: "2026-11-30T12:00:00.000Z",
    ...over,
  };
}

const good: BriefOutput = {
  headline: "North wind is cooling the shallows",
  brief: "Three days of north wind have pushed cold water toward shore. Surface is 44 °F, down 6 degrees in a week, and the modeled break sits near 40 ft.",
  what_changed: "Surface is 6 degrees colder than last week.",
  fishing_meaning: { text: "With cold water near shore, brown trout sit in the top of the water.", rule_codes: ["B10"] },
  facts_used: ["surface", "break", "wind_run"],
};
const edit = (f: (o: BriefOutput) => void): BriefOutput => { const o = structuredClone(good); f(o); return o; };

describe("the brief's facts", () => {
  it("the surface change over 24 hours and 7 days comes from the station's own readings", () => {
    const at = (h: number, c: number) => ({ observed_at: new Date(NOW.getTime() - h * 3_600_000), water_temp_c: c });
    // 44 °F now is 6.7 °C; 24 h ago 7.8 °C (46 °F); a week ago 10 °C (50 °F).
    const change = surfaceChangeFrom([at(0.3, 6.7), at(12, 7.2), at(24, 7.8), at(100, 9), at(166, 10)], NOW);
    expect(change).toEqual({ change_24h_f: -2, change_7d_f: -6 });
    // With no reading near a week back, the week's change is not said.
    expect(surfaceChangeFrom([at(0.3, 6.7), at(24, 7.8)], NOW)).toEqual({ change_24h_f: -2, change_7d_f: null });
    expect(surfaceChangeFrom([], NOW)).toEqual({ change_24h_f: null, change_7d_f: null });
  });

  it("on Home there are no fired rules to cite; on the setup the first setup's rules are listed with their sentences", () => {
    const rec = recLike();
    expect(briefFacts(rec, { place: "home", surface: null, now: NOW }).fired_rules).toEqual([]);
    const setup = briefFacts(rec, { place: "setup", surface: null, now: NOW });
    expect(setup.fired_rules.map((r) => r.code)).toEqual(["R05", "R12"]);
    expect(setup.fired_rules[0]!.says).toMatch(/preferred temperature band/);
  });

  it("wind now is the station's newest hour; the run is the direction most of the record came from", () => {
    const f = briefFacts(recLike(), { place: "home", surface: { change_24h_f: -1, change_7d_f: -6 }, now: NOW });
    expect(f.wind_now).toEqual({ from: "north-northwest", speed_mph: 14 });
    expect(f.wind_run).toEqual({ from: "north", hours: 3, of_hours: 4 });
    expect(f.surface).toEqual({ temp_f: 44, source: "measured", change_24h_f: -1, change_7d_f: -6 });
    expect(f.break).toEqual({ min_ft: 39, max_ft: 42, temp_f: null, source_level: "1m", modeled: true });
    expect(f.readings_old).toBe(false);
  });

  it("on another day, today's measured wind, waves and wind run are left out", () => {
    const rec = recLike();
    (rec.conditions as { day_kind: string }).day_kind = "forecast";
    expect(briefFacts(rec, { place: "home", surface: null, now: NOW })).toMatchObject({ wind_now: null, wind_run: null, waves_ft: null, readings_old: false });
  });

  it("readings over 6 hours old are flagged", () => {
    const rec = recLike();
    rec.conditions.age_minutes = 7 * 60;
    expect(briefFacts(rec, { place: "home", surface: null, now: NOW })).toMatchObject({ readings_old: true, reading_age_hours: 7 });
  });

  it("no forecast or alert is ever part of the facts", () => {
    const f = briefFacts(recLike(), { place: "home", surface: null, now: NOW });
    expect(JSON.stringify(f)).not.toMatch(/Small Craft|forecast_panel|hazard/i);
  });
});

describe("checks on the brief", () => {
  const check = (o: BriefOutput, f = facts()) => checkBrief(o, f);
  it("a brief that keeps to the facts passes", () => expect(check(good)).toEqual([]));

  it("a number missing from the facts is rejected", () => {
    expect(check(edit((o) => { o.brief = "Surface is 47 °F and the modeled break sits near 40 ft."; })).join()).toMatch(/states 47/);
  });

  it("with a weather alert in force, the brief may not call the water calm, light, steady or easy (the alert row says the rest)", () => {
    const alerting = facts({ alert_in_force: true });
    expect(check(edit((o) => { o.headline = "Calm and steady near shore today"; }), alerting).join()).toMatch(/alert in force: "calm"/);
    expect(check(edit((o) => { o.brief = o.brief.replace(/^/, "Winds are light and easy. "); }), alerting).join()).toMatch(/alert in force: "light"/);
    // Without an alert the same words are fine, and the alert itself is never named either way.
    expect(check(edit((o) => { o.headline = "Calm and steady near shore today"; })).join()).not.toMatch(/alert in force/);
    expect(check(edit((o) => { o.headline = "Small craft advisory until Friday"; }), alerting).join()).toMatch(/names the alert/);
    // A temperature that held steady, and first light, are not the water's mood.
    expect(check(edit((o) => { o.brief = o.brief.replace(/^/, "The surface held steady and flat overnight; fish first light. "); }), alerting).join()).not.toMatch(/alert in force/);
  });

  it("a rule code that did not fire is rejected", () => {
    expect(check(edit((o) => { o.fishing_meaning!.rule_codes = ["R05"]; })).join()).toMatch(/R05/);
  });

  it("a modeled temperature must be called modeled; a later date's must be called a forecast", () => {
    expect(check(edit((o) => { o.brief = "Surface is 44 °F and the break sits near 40 ft."; })).join()).toMatch(/modeled/);
    const later = facts({ day_kind: "forecast", surface: { temp_f: 44, source: "modeled", change_24h_f: null, change_7d_f: null } });
    expect(check(good, later).join()).toMatch(/forecast/);
    expect(check(edit((o) => { o.brief = "The model's forecast puts the surface at 44 °F and the break near 40 ft."; }), later)).toEqual([]);
  });

  it("readings over 6 hours old must be said to be old", () => {
    const old = facts({ readings_old: true, reading_age_hours: 7 });
    expect(check(good, old).join()).toMatch(/old/);
    expect(check(edit((o) => { o.brief = "These readings are 7 hours old. Surface was 44 °F and the modeled break near 40 ft."; }), old)).toEqual([]);
  });

  it("no alert, forecast talk, safety advice or promise of fish", () => {
    for (const text of ["A small craft advisory is up until 4 PM.", "Gale warning tonight.", "Winds are forecast to build.", "Stay in port this morning.", "You will catch fish near shore."]) {
      expect(check(edit((o) => { o.brief = text; })).length, text).toBeGreaterThan(0);
    }
  });

  it("no lure or colour the engine did not return; a cited rule's own words may be used", () => {
    expect(check(edit((o) => { o.brief = "Run chartreuse spoons near the modeled 40 ft break."; })).join()).toMatch(/chartreuse|spoons/);
    expect(check(edit((o) => { o.fishing_meaning = { text: "In low light, black and gold show best.", rule_codes: ["B05"] }; }))).toEqual([]);
  });

  it("only the season's fish are named", () => {
    expect(check(edit((o) => { o.brief = "Kings are deep offshore; the modeled break is near 40 ft."; })).join()).toMatch(/kings/);
  });

  it("length limits hold", () => {
    expect(check(edit((o) => { o.headline = "North wind is cooling the shallows along the whole shore"; })).join()).toMatch(/headline/);
    expect(check(edit((o) => { o.brief = "One. Two. Three. The modeled break is near 40 ft."; })).join()).toMatch(/three sentences/);
    expect(check(edit((o) => { o.what_changed = "Colder. Windier."; })).join()).toMatch(/one sentence/);
  });

  it("on Home a For the spread sentence is not allowed", () => {
    expect(check(good, facts({ place: "home", fired_rules: [] })).join()).toMatch(/For the spread/);
  });
});

describe("the templates", () => {
  it("the brief's template is filled straight from the readings", () => {
    expect(templateBrief(facts()).headline).toBe("Surface 44 °F. Break near 40 ft. Wind NNW at 14 mph.");
    expect(templateBrief(facts({ break: null, wind_now: null })).headline).toBe("Surface 44 °F.");
    expect(templateBrief(facts({ surface: null, break: null, wind_now: null })).headline).toBe("No readings for this port right now.");
  });
  it("the digest's template lists species, depth range and the newest date", () => {
    expect(templateDigest(digest())).toBe("Chinook and lake trout in reports, 60 to 110 ft down. Newest report November 27.");
  });
});

describe("the digest's facts and checks", () => {
  it("follows the season's species: in the cold season salmon-only lines are left out", () => {
    const d = digestFacts({ port: "Muskegon", species: ["brown_trout", "steelhead", "lake_trout", "coho", "trout", "salmon"], app: null, reports: [
      row({ species: "chinook", lure_depth_min_ft: 80, lure_depth_max_ft: 120 }),
      row({ species: "brown_trout", lure_depth_min_ft: 0, lure_depth_max_ft: 10, lures: ["stickbaits"], report_date: "2026-11-20" }),
    ] });
    expect(d.species).toEqual(["brown_trout"]);
    expect(d.depth_ft).toEqual({ min: 0, max: 10 });
    expect(d.reports.map((r) => r.species)).toEqual(["brown_trout"]);
  });

  it("app anglers join only as a grouped count, and add their source and one row", () => {
    const d = digestFacts({ port: "Muskegon", species: ["chinook", "salmon"], reports: [row({})], app: { anglers: 5, catches: 5, species: ["chinook"], lure_types: ["spoon"], depth_ft: { min: 70, max: 90 }, first: "2026-11-12", last: "2026-11-25" } });
    expect(d.sources).toEqual(["Michigan DNR", "Anglers on this app"]);
    expect(d.report_count).toBe(2);
    expect(d.depth_ft).toEqual({ min: 60, max: 110 });
    expect(JSON.stringify(d)).not.toMatch(/user_id|email/);
  });

  it("a digest that keeps to the reports passes; a number they don't hold is rejected", () => {
    expect(checkDigest({ digest: "Reports put Chinook and lake trout 60 to 110 ft down, mostly on spoons." }, digest())).toEqual([]);
    expect(checkDigest({ digest: "Reports put Chinook 60 to 140 ft down." }, digest()).join()).toMatch(/140/);
    expect(checkDigest({ digest: "One. Two. Three. Four." }, digest()).join()).toMatch(/three sentences/);
  });
});

function row(over: Partial<DigestFacts["reports"][number]>): DigestFacts["reports"][number] {
  return { port: "Muskegon", report_date: "2026-11-27", species: "chinook", fished_from: "boat", water_depth_min_ft: null, water_depth_max_ft: null, lure_depth_min_ft: 60, lure_depth_max_ft: 110, lures: ["spoons"], distance_mi: 0, ...over };
}
function digest(): DigestFacts {
  return digestFacts({ port: "Muskegon", species: ["chinook", "salmon", "lake_trout"], app: null, reports: [row({}), row({ species: "lake_trout", report_date: "2026-11-20", lure_depth_min_ft: 80, lure_depth_max_ft: 100 })] });
}

/** The parts of a recommendation the brief reads. */
function recLike() {
  return {
    status: "ok" as const,
    season: { cold: false, targets: ["Chinook"], period: "fall" },
    engine: {
      mode: "offshore", upwelling_likely: true, depth_ft: { min: 39, max: 57 },
      setups: [{ lure_type: "spoon", rule_codes: ["R05", "R12"] }], fired: [{ code: "R05", stage: "depth", tags: ["science"] }, { code: "R12", stage: "color", tags: ["science", "reports"] }],
      target: "chinook",
    },
    conditions: {
      port: { name: "Muskegon" }, day_kind: "today", observations_at: "2026-11-30T14:20:00.000Z", age_minutes: 20,
      water_temp_surface_f: 44, surface_source: "Measured", temp_source_level: "1m",
      model: { run_at: "2026-11-30T12:00:00.000Z", is_forecast: false, point: "mid", upwelling: true, points: [{ label: "mid", break_ft: { min: 39, max: 42 } }] },
      temp_profile: null, sky: "overcast",
      wind_strip: { station: "Muskegon", hours: [{ hours_ago: 0, dir_deg: 337, speed_mph: 14 }, { hours_ago: 1, dir_deg: 0, speed_mph: 12 }] },
      wind_history: [{ hours_ago: 0, dir_deg: 350 }, { hours_ago: 1, dir_deg: 5 }, { hours_ago: 2, dir_deg: 10 }, { hours_ago: 3, dir_deg: 200 }],
      readings: [{ wave_height_ft: 3, age_minutes: 20 }],
      forecast_panel: { alerts: [{ headline: "Small Craft Advisory" }] },
    },
    inputs: { clarity: "clear", sky: "overcast" },
    temp_source_level: "1m",
  } as unknown as Parameters<typeof briefFacts>[0];
}

describe("a walleye port's brief (docs/LAKES-WALLEYE-SPEC.md, 12)", () => {
  const PLACE = { lake: "Lake Erie", basin: "erie_west", wave: { height_ft: 2.46, period_s: 3 }, steep_min_ft: 1.5 };
  function walleyeRec() {
    const rec = recLike();
    rec.engine.target = "walleye";
    rec.engine.upwelling_likely = true;
    (rec.conditions as unknown as { port: { name: string } }).port = { name: "Monroe" };
    // The engine's own default, which nobody answered: it must never be said.
    (rec as unknown as { inputs: { clarity?: string } }).inputs = { ...(rec as unknown as { inputs?: object }).inputs, clarity: "clear" };
    return rec as never;
  }
  const wf = (over: Partial<NonNullable<BriefFacts["walleye"]>> = {}, more: Partial<BriefFacts> = {}) =>
    facts({ port: "Monroe", upwelling: null, break: null, fired_rules: [], place: "home", season: { cold: false, mode: null, targets: ["Walleye"], rules: "Walleye rules" }, surface: { temp_f: 58, source: "measured", change_24h_f: 1, change_7d_f: 4 }, wind_now: { from: "southwest", speed_mph: 10 }, wind_run: { from: "southwest", hours: 50, of_hours: 72 }, clarity: "murky",
      walleye: { lake: "Lake Erie", basin: "Western Basin", clarity: "Muddy", chop: { height_ft: 2.5, period_s: 3 }, ...over }, ...more });
  const ok: BriefOutput = {
    headline: "Lake Erie is warming and muddy",
    brief: "Three days of southwest wind have stirred the Western Basin, and the water is muddy. Surface is 58 °F, up 4 degrees in a week. Waves are 2.5 ft at 3 seconds: short, steep chop.",
    what_changed: "Surface is 4 degrees warmer than last week.", fishing_meaning: null, facts_used: ["walleye", "surface", "wind_run"],
  };
  const change = (f: (o: BriefOutput) => void): BriefOutput => { const o = structuredClone(ok); f(o); return o; };

  it("the facts name the lake and basin, say Muddy for murky water, name walleye alone and carry no upwelling", () => {
    const f = briefFacts(walleyeRec(), { place: "setup", surface: null, now: NOW, walleye: PLACE, clarity_answer: "murky" });
    expect(f.walleye).toEqual({ lake: "Lake Erie", basin: "Western Basin", clarity: "Muddy", chop: { height_ft: 2.5, period_s: 3 } });
    expect(f.season).toMatchObject({ targets: ["Walleye"], rules: "Walleye rules" });
    expect(f.upwelling).toBeNull();
    // Home's brief is shared by everyone at the port, so it says no clarity, whatever one angler answered; nor does "Not sure".
    expect(briefFacts(walleyeRec(), { place: "home", surface: null, now: NOW, walleye: PLACE, clarity_answer: "murky" }).walleye!.clarity).toBeNull();
    expect(briefFacts(walleyeRec(), { place: "setup", surface: null, now: NOW, walleye: PLACE }).walleye!.clarity).toBeNull();
    expect(briefFacts(walleyeRec(), { place: "setup", surface: null, now: NOW, walleye: PLACE, clarity_answer: "unknown" }).walleye!.clarity).toBeNull();
  });

  it("a measured wave is chop only when it is steep and at least the port's height; never for another day", () => {
    const chop = (wave: { height_ft: number; period_s: number | null } | null, min: number | null = 1.5) => briefFacts(walleyeRec(), { place: "home", surface: null, now: NOW, walleye: { ...PLACE, wave, steep_min_ft: min } }).walleye!.chop;
    expect(chop({ height_ft: 1.2, period_s: 2 })).toBeNull();       // steep but under 1.5 ft
    expect(chop({ height_ft: 2.5, period_s: 6 })).toBeNull();       // tall but not steep
    expect(chop({ height_ft: 2.5, period_s: null })).toBeNull();
    expect(chop({ height_ft: 2.5, period_s: 3 }, null)).toBeNull(); // no height set for this port
    expect(chop(null)).toBeNull();
    expect(chop({ height_ft: 1.6, period_s: 2.5 })).toEqual({ height_ft: 1.6, period_s: 2.5 });
    const other = walleyeRec() as unknown as { conditions: { day_kind: string } };
    other.conditions.day_kind = "forecast";
    expect(briefFacts(other as never, { place: "home", surface: null, now: NOW, walleye: PLACE }).walleye!.chop).toBeNull();
  });

  it("a salmon and trout port's facts are as they were: no walleye part, whatever is passed", () => {
    const f = briefFacts(recLike() as never, { place: "home", surface: null, now: NOW, walleye: PLACE });
    expect("walleye" in f).toBe(false);
    expect(f.season.targets).toEqual(["Chinook"]);
    expect(f.upwelling).toBe(true);
  });

  it("a brief that names the lake and basin, says muddy and names the chop passes", () => {
    expect(checkBrief(ok, wf())).toEqual([]);
  });

  it("is rejected when it leaves out the lake or the basin, or names another lake", () => {
    expect(checkBrief(change((o) => { o.headline = "The water is warming and muddy"; }), wf()).join()).toMatch(/does not name Lake Erie/);
    expect(checkBrief(change((o) => { o.brief = o.brief.replace("the Western Basin", "the lake"); }), wf()).join()).toMatch(/does not name the Western Basin/);
    expect(checkBrief(change((o) => { o.brief = `${o.brief.split(". ")[0]}. Lake Michigan is colder.`; }), wf()).join()).toMatch(/names Lake Michigan/);
  });

  it("is rejected for murky, for a clarity the facts do not hold, for salmon or trout, and for chop the facts do not hold", () => {
    expect(checkBrief(change((o) => { o.brief = o.brief.replace("muddy", "murky"); o.headline = "Lake Erie is warming"; }), wf()).join()).toMatch(/says "murky"/);
    expect(checkBrief(ok, wf({ clarity: "Stained" })).join()).toMatch(/says the water is muddy/);
    expect(checkBrief(ok, wf({ clarity: null })).join()).toMatch(/says the water is muddy/);
    expect(checkBrief(change((o) => { o.what_changed = "Surface is 4 degrees warmer than last week, which salmon like."; }), wf()).join()).toMatch(/salmon or trout/);
    expect(checkBrief(ok, wf({ chop: null })).join()).toMatch(/steep or chop/);
    // Its numbers are the facts' numbers: a period the facts do not hold is refused.
    expect(checkBrief(change((o) => { o.brief = o.brief.replace("3 seconds", "5 seconds"); }), wf()).join()).toMatch(/states 5/);
  });

  it("the template line starts with the lake and basin and says the water in the port's word", () => {
    expect(templateBrief(wf()).headline).toBe("Lake Erie, Western Basin. Surface 58 °F. Wind SW at 10 mph. Water muddy.");
    expect(templateBrief(wf({ basin: null, clarity: null }, { surface: null, wind_now: null })).headline).toBe("Lake Erie. No readings for this port right now.");
  });
});
