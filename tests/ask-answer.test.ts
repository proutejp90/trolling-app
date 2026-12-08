import { describe, expect, it } from "vitest";
import { buildCards, checkAnswer, classify, keywordPlan, sourceLine, templateAnswer } from "../src/server/ask/answer";
import type { LookupResult } from "../src/server/ask/lookups";
import { summarizeWorking } from "../src/server/ask/working";

const place = { port: "Ludington", port_from: "question" as const, date: "2026-10-14", part_of_day: null, month: null };

describe("which kind of question (the keyword router used without a model)", () => {
  it("reads the seven example types", () => {
    expect(classify("What's working out of Ludington right now?")).toBe("working");
    expect(classify("How's the water off Grand Haven tomorrow morning?")).toBe("conditions");
    expect(classify("Where's the temperature break today?")).toBe("conditions");
    expect(classify("What worked for me in August around 80 feet?")).toBe("log");
    expect(classify("Is it fishable Saturday out of Muskegon?")).toBe("fishable");
    expect(classify("Why spoons over flies today?")).toBe("why");
    expect(classify("Green glow flashers")).toBe("lures");
    expect(classify("Do you have any UV blue spoons?")).toBe("lures");
    expect(classify("Meat rig heads in green")).toBe("lures");
    expect(classify("What's working here this week?")).toBe("working");
  });
  it("plans at most four lookups, with the port and date the words name", () => {
    expect(keywordPlan("working", "What's working out of Ludington right now?", place)).toEqual([
      { lookup: "get_whats_working", args: { port: "Ludington" } },
      { lookup: "get_conditions", args: { port: "Ludington", date: "2026-10-14" } },
      { lookup: "get_recommendation", args: { port: "Ludington", date: "2026-10-14" } },
    ]);
    expect(keywordPlan("log", "What worked for me in August around 80 feet?", { ...place, port: "Ludington", port_from: "home", month: { year: 2026, month: 8 } })).toEqual([
      { lookup: "get_my_log", args: { month: { year: 2026, month: 8 }, depth_min_ft: 70, depth_max_ft: 90 } },
    ]);
    expect(keywordPlan("why", "Why spoons over flies today?", place).map((c) => c.lookup)).toEqual(["explain_recommendation", "get_recommendation"]);
    expect(keywordPlan("lures", "Green glow flashers", place)).toEqual([{ lookup: "search_catalog", args: { text: "Green glow flashers" } }]);
  });
});

const working = summarizeWorking({
  port: "Ludington", windowDays: 21, floor: 5, shared: null, now: new Date("2026-10-14T14:00:00Z"),
  rows: [
    { port: "Ludington", report_date: "2026-10-10", distance_mi: 0, lure_depth_min_ft: 50, lure_depth_max_ft: 70, water_depth_min_ft: 100, water_depth_max_ft: 140, lures: ["spoons"], colors: ["green glow"] },
    { port: "Ludington", report_date: "2026-10-06", distance_mi: 0, lure_depth_min_ft: 55, lure_depth_max_ft: 70, water_depth_min_ft: 110, water_depth_max_ft: 150, lures: ["spoons", "flasher and fly"], colors: ["green glow"] },
    { port: "Ludington", report_date: "2026-10-04", distance_mi: 0, lure_depth_min_ft: 60, lure_depth_max_ft: 70, water_depth_min_ft: null, water_depth_max_ft: null, lures: ["spoons"], colors: ["blue"] },
  ],
});
const results: LookupResult[] = [
  { lookup: "get_whats_working", input: { port: "Ludington", days: 21 }, data: working },
  { lookup: "get_conditions", input: { port: "Ludington", date: "2026-10-14" }, data: {
    port: "Ludington", date: "2026-10-14", day_kind: "today", part_of_day: null, surface: { temp_f: 58, source: "measured", station: "Ludington Buoy", age_minutes: 40 },
    break: { min_ft: 50, max_ft: 50, source: "buoy profile" }, wind: { from: "southwest", mph: { min: 8, max: 12 }, source: "forecast" }, waves: { ft: 2, source: "forecast", station: null, age_minutes: null },
    sky: "bright", marine: null, alerts: [], more_url: "https://forecast.weather.gov", source: "Ludington Buoy · 40 min old", missing: [] } },
  { lookup: "get_recommendation", input: { port: "Ludington", date: "2026-10-14" }, data: {
    port: "Ludington", date: "2026-10-14", status: "ok", recommendation_id: null, confidence: "medium", target: "chinook", depth_ft: { min: 50, max: 60 }, speed_mph: { min: 2.2, max: 2.6 },
    setups: [{ rank: 1, lure_type: "Spoon", lure: "Magnum spoon", finish: "Green glow", depth_ft: { min: 50, max: 60 }, speed_mph: { min: 2.2, max: 2.6 } }], questions: [] } },
];

describe("the answer built from the results alone (no model)", () => {
  it("what's working: the depth range, presentation and color, then how fresh it is", () => {
    const a = templateAnswer("working", results, place);
    expect(a.answer).toBe("Ludington reports put fish at 50 to 70 ft over 100 to 150 ft of water, mostly on spoons in green glow. From 3 reports in the last 10 days. Today's break is at 50 ft, the top of the band.");
    expect(a.emphasis).toEqual(["50 to 70 ft"]);
    expect(checkAnswer(a.answer, a.emphasis, results, place)).toEqual([]);
  });
  it("source line and cards come from the lookups, in the Y3 order", () => {
    expect(sourceLine(results)).toBe("From 3 DNR reports, Ludington Buoy and the app's rules.");
    const cards = buildCards(results);
    expect(cards.map((c) => c.kind)).toEqual(["working", "conditions", "setup"]);
    expect(cards[0]).toMatchObject({ header: "Ludington · DNR · last 10 days", numbers: [{ label: "Depth", value: "50–70 ft" }, { label: "Water", value: "100–150 ft" }, { label: "Speed", value: "—" }], today_line: "Today's break is at 50 ft, the top of the band." });
    expect(cards[0]!.bands).toEqual([{ label: "50–60 ft", reports: 2 }, { label: "60–70 ft", reports: 3 }]);
    expect(cards[0]!.lures).toEqual([{ name: "Spoons", line: "3 of 3 reports", photo: null }, { name: "Green glow", line: "2 of 3 reports", photo: null }, { name: "Flasher and fly", line: "1 of 3 reports", photo: null }, { name: "Blue", line: "1 of 3 reports", photo: null }]);
    expect(cards[1]).toMatchObject({ header: "Ludington Buoy · 40 min old", numbers: [{ label: "Break", value: "50 ft" }, { label: "Surface", value: "58 °F" }, { label: "Waves", value: "2 ft" }] });
    expect(cards[2]).toMatchObject({ line: "Magnum spoon, Green glow at 50–60 ft", link: { href: "/?port=Ludington" } });
  });
  it("is it fishable: what the forecast shows, never go or stay", () => {
    const a = templateAnswer("fishable", results.slice(1, 2), place);
    expect(a.answer).toBe("The forecast for Ludington shows waves to 2 ft and southwest wind 8 to 12 mph. The marine forecast has the detail.");
    expect(checkAnswer(a.answer, a.emphasis, results, place)).toEqual([]);
  });
});

describe("the check (docs/ASK-TERN.md, 2.6)", () => {
  it("rejects a depth, speed or lure that is not in the results", () => {
    expect(checkAnswer("Run spoons at 90 ft.", [], results, place)).toContain("states 90, which no lookup returned");
    expect(checkAnswer("Try 3.4 mph.", [], results, place)).toContain("states 3.4, which no lookup returned");
    expect(checkAnswer("Run a firetiger plug at 60 ft.", [], results, place)).toEqual(expect.arrayContaining([expect.stringMatching(/firetiger/), expect.stringMatching(/plug/)]));
  });
  it("rejects another port or another day, advice to go or stay, and anything over 60 words", () => {
    expect(checkAnswer("Manistee has fish at 60 ft.", [], results, place)).toContain("names Manistee, which was not looked up");
    expect(checkAnswer("On Saturday the break is at 50 ft.", [], results, place)).toContain("names Saturday, but the lookups are for Wednesday");
    expect(checkAnswer("It looks safe, head out.", [], results, place).length).toBeGreaterThan(0);
    expect(checkAnswer(Array(61).fill("fish").join(" "), [], results, place)).toContain("is 61 words; the most is 60");
    expect(checkAnswer("Fish are at 50 ft.", ["60 ft"], results, place)).toContain('emphasis "60 ft" is not in the answer');
  });
});

describe("the other lakes (docs/LAKES-WALLEYE-SPEC.md, 12)", () => {
  const erie = { port: "Luna Pier", port_from: "lake" as const, date: "2026-10-14", part_of_day: null, month: null, lake: "Lake Erie", basin: null };
  const linkData = (over: Record<string, unknown> = {}) => ({
    port: "Luna Pier", lake: "Lake Erie", link: { jurisdiction: "ON", name: "Ontario", url: "https://www.ontario.ca/zone-19" }, asked: null,
    notices: [{ kind: "algae" as const, text: "Algae bloom forecast active", url: "https://example.gov/algae", showing: true }], notice_asked: null, ...over,
  });
  const links = (over: Record<string, unknown> = {}): LookupResult => ({ lookup: "get_port_links", input: { port: "Luna Pier" }, data: linkData(over) });
  const walleyeWork = summarizeWorking({
    port: "Luna Pier", windowDays: 21, floor: 5, now: new Date("2026-10-14T14:00:00Z"), shared: null, walleye: true, fallback: { level: "report", label: "Michigan DNR report, Oct 8" },
    rows: [{ port: "Luna Pier", report_date: "2026-10-08", distance_mi: 0, lure_depth_min_ft: 18, lure_depth_max_ft: 24, water_depth_min_ft: null, water_depth_max_ft: null, lures: ["crawler harness"], colors: ["purple"] }],
  });
  const setup: LookupResult = { lookup: "get_recommendation", input: { port: "Luna Pier", date: "2026-10-14" }, data: {
    port: "Luna Pier", date: "2026-10-14", status: "ok", recommendation_id: null, confidence: "medium", target: "walleye", depth_ft: { min: 18, max: 22 }, speed_mph: { min: 2, max: 2 },
    setups: [{ rank: 1, lure_type: "Crankbait", lure: "Bandit Walleye Deep", finish: "Purple Chrome", depth_ft: { min: 18, max: 22 }, speed_mph: { min: 2, max: 2 } }], questions: [], depth_label: "your sonar marks" } };

  it("limits and notices are read only for a port that links out, so Lake Michigan's questions are read as before", () => {
    expect(classify("What's the walleye limit in Ontario?", { links: true })).toBe("limits");
    expect(classify("Do I need an Ontario licence?", { links: true })).toBe("limits");
    expect(classify("Is there an algae bloom?", { links: true })).toBe("notice");
    expect(classify("What's the walleye limit in Ontario?")).not.toBe("limits");
    expect(classify("Is there an algae bloom?")).not.toBe("notice");
    expect(keywordPlan("limits", "What's the walleye limit in Ontario?", erie)).toEqual([{ lookup: "get_port_links", args: { port: "Luna Pier", jurisdiction: "ON" } }]);
    expect(keywordPlan("limits", "What's the limit here?", erie)).toEqual([{ lookup: "get_port_links", args: { port: "Luna Pier" } }]);
    expect(keywordPlan("notice", "Any low oxygen near bottom?", erie)).toEqual([{ lookup: "get_port_links", args: { port: "Luna Pier", notice: "low_oxygen" } }]);
  });
  it("a limits answer is a link and never a number or a rule", () => {
    const t = templateAnswer("limits", [links()], erie);
    expect(t.answer).toBe("Waypoint does not state limits, seasons or licence rules. Ontario sets them for its waters of Lake Erie: its own page is linked below.");
    expect(t.answer).not.toMatch(/\d/);
    expect(buildCards([links({ notices: [] })])).toEqual([{ kind: "links", lookup: "get_port_links", title: "Check current limits", header: "Ontario · Lake Erie", link: { href: "https://www.ontario.ca/zone-19", label: "Ontario's page" } }]);
    expect(templateAnswer("limits", [links({ link: null, asked: "Ohio" })], erie).answer).toBe("Waypoint does not state limits, seasons or licence rules. It has no page yet for Ohio on Lake Erie.");
  });
  it("an algae answer is the status line and the link in season, and says nothing is showing out of it", () => {
    const inSeason = templateAnswer("notice", [links({ notice_asked: "algae" })], erie);
    expect(inSeason.answer).toBe("Algae bloom forecast active for Lake Erie. The forecast's own page, linked below, shows where. Waypoint does not say whether it reaches Luna Pier.");
    expect(buildCards([links({ link: null, notice_asked: "algae" })]).map((c) => [c.title, c.link.href])).toEqual([["Algae bloom forecast active", "https://example.gov/algae"]]);
    const out = [links({ link: null, notice_asked: "algae", notices: [{ kind: "algae", text: "Algae bloom forecast active", url: "https://example.gov/algae", showing: false }] })];
    expect(templateAnswer("notice", out, erie).answer).toBe("No algae bloom forecast notice is showing for Luna Pier now.");
    expect(buildCards(out)).toEqual([]);
    expect(templateAnswer("notice", [links({ notice_asked: "low_oxygen" })], erie).answer).toBe("Waypoint has no low oxygen forecast notice for Luna Pier.");
  });
  it("names the port in the source line when the question named a lake or a basin", () => {
    const rs: LookupResult[] = [{ lookup: "get_whats_working", input: { port: "Luna Pier", days: 21 }, data: walleyeWork }];
    expect(sourceLine(rs, erie)).toBe("For Luna Pier, Lake Erie. From 1 DNR report.");
    expect(sourceLine(rs, { ...erie, port_from: "basin", basin: "the Western Basin" })).toBe("For Luna Pier, Western Basin, Lake Erie. From 1 DNR report.");
    expect(sourceLine(rs, { ...erie, port_from: "question" })).toBe("From 1 DNR report.");
  });
  it("a walleye depth is said with where it came from, in the template and in the check", () => {
    const rs: LookupResult[] = [{ lookup: "get_whats_working", input: { port: "Luna Pier", days: 21 }, data: walleyeWork }, setup];
    expect(templateAnswer("working", rs, erie).answer).toBe("DNR reports near Luna Pier put walleye at 18 to 24 ft, mostly on crawler harness in purple. From 1 report in the last 6 days.");
    expect(templateAnswer("setup", rs, erie).answer).toBe("Today's top setup at Luna Pier: Bandit Walleye Deep, Purple Chrome at 18 to 22 ft, from your sonar marks, 2 mph.");
    for (const kind of ["working", "setup"] as const) expect(checkAnswer(templateAnswer(kind, rs, erie).answer, [], rs, erie)).toEqual([]);
    expect(checkAnswer("Run crankbaits at 18 to 22 ft.", [], rs, erie).join(" ")).toMatch(/without saying where it came from/);
    expect(checkAnswer("Your sonar marks put the crankbait at 18 to 22 ft.", [], rs, erie)).toEqual([]);
  });
  it("a walleye port with no report says which level stands in, and its conditions never speak of a break", () => {
    const none = summarizeWorking({ port: "Luna Pier", windowDays: 21, floor: 5, now: new Date("2026-10-14T14:00:00Z"), shared: null, rows: [], walleye: true, fallback: { level: "pattern", label: "Starting pattern. No catches logged here yet." } });
    expect(templateAnswer("working", [{ lookup: "get_whats_working", input: { port: "Luna Pier", days: 21 }, data: none }], erie).answer).toBe("No reports from Luna Pier in the last 21 days. Starting pattern. No catches logged here yet.");
    const c: LookupResult = { lookup: "get_conditions", input: { port: "Luna Pier", date: "2026-10-14" }, data: {
      port: "Luna Pier", date: "2026-10-14", day_kind: "today", part_of_day: null, surface: { temp_f: 58, source: "modeled", station: null, age_minutes: null }, break: null,
      wind: { from: "west", mph: { min: 8, max: 12 }, source: "forecast" }, waves: { ft: 2, source: "forecast", station: null, age_minutes: null }, sky: null, marine: null, alerts: [], more_url: "", walleye: true, source: "NOAA lake model", missing: [] } };
    expect(templateAnswer("conditions", [c], erie).answer).toBe("Off Luna Pier: surface 58 °F, west wind 8 to 12 mph, waves 2 ft.");
    expect(buildCards([c])[0]!.numbers!.map((n) => n.label)).toEqual(["Surface", "Waves"]);
  });
});
