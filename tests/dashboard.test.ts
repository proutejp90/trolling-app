/** The desktop dashboard's arithmetic (docs/WATERLINE-3.md, part B): which tiles fit, and what each one says. */
import { describe, expect, it } from "vitest";
import { barPct, dateLabel, depthScale, lureTiles, nextHours, planRow, rangeWords, stationRows, topReasons, usedStation, windowCard } from "../src/lib/dashboard";

const setup = (rank: number, lure_type: string, depth: [number, number], speed: [number, number]) => ({ rank, lure_type, depth_ft: { min: depth[0], max: depth[1] }, speed_mph: { min: speed[0], max: speed[1] } });
const TZ = "America/Detroit";

describe("planRow", () => {
  it("fills twelve columns whatever the spread: the plan is always four", () => {
    expect(planRow(2)).toEqual({ plan: 4, lure: 2, breakTile: true, water: true });   // 4 + 2 + 2 + 2 + 2
    expect(planRow(1)).toEqual({ plan: 4, lure: 4, breakTile: true, water: true });   // 4 + 4 + 2 + 2
    expect(planRow(3)).toEqual({ plan: 4, lure: 2, breakTile: true, water: false });  // 4 + 6 + 2
    expect(planRow(4)).toEqual({ plan: 4, lure: 2, breakTile: false, water: false }); // 4 + 8
    for (const n of [1, 2, 3, 4]) { const r = planRow(n); expect(r.plan + n * r.lure + (r.breakTile ? 2 : 0) + (r.water ? 2 : 0)).toBe(12); }
  });
});

describe("lureTiles", () => {
  const setups = [setup(1, "spoon", [55, 70], [2.2, 2.6]), setup(2, "spoon", [60, 75], [2.2, 2.6]), setup(3, "flasher_fly", [80, 95], [2.0, 2.4])];
  it("is one tile a lure type, in the spread's order, with its lines, its depth and speed, and the top pick marked", () => {
    expect(lureTiles(setups)).toEqual([
      { type: "spoon", name: "Spoon", lines: 2, depth: { min: 55, max: 75 }, speed: { min: 2.2, max: 2.6 }, top: true },
      { type: "flasher_fly", name: "Flasher and fly", lines: 1, depth: { min: 80, max: 95 }, speed: { min: 2.0, max: 2.4 }, top: false },
    ]);
  });
  it("says a range with an en dash and no spaces, and one number when both ends match", () => {
    expect([rangeWords({ min: 55, max: 75 }), rangeWords({ min: 2.2, max: 2.6 }, 1), rangeWords({ min: 60, max: 60 }), rangeWords({ min: 2, max: 2.4 }, 1)]).toEqual(["55–75", "2.2–2.6", "60", "2.0–2.4"]);
  });
});

describe("depth bars", () => {
  it("run from the surface to the water's depth, or to the deepest thing drawn when that is deeper", () => {
    expect(depthScale(120, [{ min: 55, max: 75 }])).toBe(120);
    expect(depthScale(60, [{ min: 55, max: 75 }])).toBe(75);
    expect(depthScale(null, [{ min: 55, max: 75 }, { min: 80, max: 95 }])).toBe(95);
  });
  it("place a range as a share of that depth, never thinner than a sliver and never past the end", () => {
    expect(barPct({ min: 30, max: 60 }, 120)).toEqual({ left: 25, width: 25 });
    expect(barPct({ min: 60, max: 60 }, 120)).toEqual({ left: 50, width: 2 });
    expect(barPct({ min: 119, max: 120 }, 120)).toEqual({ left: 98, width: 2 });
    expect(barPct({ min: 0, max: 200 }, 120)).toEqual({ left: 0, width: 100 });
  });
});

describe("the card beside the forecast", () => {
  const hours = Array.from({ length: 24 }, (_, h) => ({ valid_at: new Date(Date.UTC(2026, 9, 14, 4 + h)).toISOString(), wind_speed_mph: 8 + h, wind_dir_deg: h < 12 ? 225 : 270, sky_cover_pct: 20, precip_pct: h * 2, air_temp_f: 50 + h / 2 }));
  const waves = hours.filter((_, h) => h % 3 === 0).map((x, i) => ({ valid_at: x.valid_at, height_ft: 2 + i * 0.5 }));
  it("with chosen hours is 'During your time', and adds the air's range to wind, waves and rain", () => {
    const window = { from: Date.parse(hours[10]!.valid_at), to: Date.parse(hours[13]!.valid_at) };
    const card = windowCard(hours, waves, window, null, TZ)!;
    expect(card).toMatchObject({ title: "During your time", yours: true, hours: "10 AM–1 PM" });
    expect(card.fields).toEqual([
      { label: "Wind", value: "18–20", unit: "mph", sub: "SW turning W" },
      { label: "Waves", value: "4", unit: "ft", sub: "Steady" },
      { label: "Rain", value: "20–24", unit: "%", sub: "Highest at 12 PM" },
      { label: "Air", value: "55–56", unit: "°F", sub: "Highest at 12 PM" },
    ]);
  });
  it("without them is 'Next 4 hours' from the current hour, and is not marked as the angler's", () => {
    const now = "2026-10-14T14:20:00Z";
    expect(nextHours(now)).toEqual({ from: Date.parse("2026-10-14T14:00:00Z"), to: Date.parse("2026-10-14T18:00:00Z") });
    const card = windowCard(hours, waves, null, now, TZ)!;
    expect(card).toMatchObject({ title: "Next 4 hours", yours: false, hours: "10 AM–2 PM" });
    expect(card.fields[0]).toEqual({ label: "Wind", value: "18–21", unit: "mph", sub: "SW turning W" });
  });
  it("is nothing when no forecast hour falls in the window, or there is neither a window nor a now", () => {
    expect(windowCard(hours, waves, null, null, TZ)).toBeNull();
    expect(windowCard(hours, waves, null, "2026-10-20T14:00:00Z", TZ)).toBeNull();
  });
});

describe("why the app thinks so", () => {
  const groups = [
    { lure_type: "spoon", reasons: [{ text: "A", tags: ["science"] }, { text: "B", tags: ["reports", "lore"] }, { text: "C", tags: ["lore"] }] },
    { lure_type: "fly", reasons: [{ text: "D", tags: ["your_log"] }, { text: "A", tags: ["science"] }, { text: "E", tags: ["science"] }] },
  ];
  it("counts every reason once, lists the first four with their kinds in words, and gives the real total", () => {
    const why = topReasons(groups);
    expect(why.total).toBe(5); // "A" is given for both lure types and is one reason
    expect(why.top).toEqual([
      { text: "A", kinds: ["Science"] }, { text: "B", kinds: ["Reports", "Experience"] }, { text: "C", kinds: ["Experience"] }, { text: "D", kinds: ["Your log"] },
    ]);
    expect(why.all.map((r) => r.text)).toEqual(["A", "B", "C", "D", "E"]);
    expect(why.share.rows.map((r) => [r.label, r.count])).toEqual([["Science", 2], ["Reports", 1], ["Experience", 2], ["Your log", 1]]);
  });
});

describe("the station card", () => {
  const trend = [48, 30, 12, 2, 1].map((h) => ({ hours_ago: h, at: new Date(Date.UTC(2026, 9, 14, 14) - h * 3_600_000).toISOString(), water_temp_f: h === 30 ? null : 58 + h / 10, wind_speed_mph: 10 + h / 4, wind_dir_deg: 225, wave_height_ft: null }));
  const reading = (station: string, used_for: string[], over = {}) => ({ station, used_for, sources: ["NDBC"], age_minutes: 20, water_temp_f: 58.1, wind_speed_mph: 10.3, wind_dir_deg: 225, wave_height_ft: null, trend, ...over });
  it("is the station the result read: the one used for water, else the one used for wind, else none", () => {
    expect(usedStation([reading("A", []), reading("B", ["wind"]), reading("C", ["water"])])?.station).toBe("C");
    expect(usedStation([reading("A", []), reading("B", ["wind"])])?.station).toBe("B");
    expect(usedStation([reading("A", [])])).toBeNull();
  });
  it("gives a row for each reading the station has, with its latest value and its hours, and none for what it never reports", () => {
    const rows = stationRows(reading("C", ["water"]) as never, TZ);
    expect(rows.map((r) => [r.label, r.value, r.unit])).toEqual([["Wind", "10.3", "mph"], ["Water temp", "58.1", "°F"]]);
    expect(rows[0]!.points).toHaveLength(5);
    expect(rows[1]!.points.map((p) => p.y)).toEqual([62.8, null, 59.2, 58.2, 58.1]);
    expect(rows[1]!.points.at(-1)!.tap).toMatch(/^58\.1 °F, Wed \d+ [AP]M$/);
    expect(rows[0]!.points[0]!.tap).toMatch(/^22\.0 mph from SW \(225°\), Mon \d+ [AP]M$/); // the same words the station's own card uses
  });
});

describe("dateLabel", () => {
  it("names the plan's day", () => expect(dateLabel("2026-07-15")).toBe("Plan · Wed Jul 15"));
});

describe("Where it runs in the water", () => {
  it("ticks the depth axis every 10 ft in shallow water, wider in deep water, and ends at the bottom", async () => {
    const { depthTicks } = await import("../src/lib/dashboard");
    expect(depthTicks(62)).toEqual([0, 10, 20, 30, 40, 50, 62]);
    expect(depthTicks(120)).toEqual([0, 20, 40, 60, 80, 100, 120]);
    expect(depthTicks(200)).toEqual([0, 50, 100, 150, 200]);
    expect(depthTicks(58)).toEqual([0, 10, 20, 30, 40, 50, 58]);
    expect(depthTicks(54)).toEqual([0, 10, 20, 30, 40, 54]);
  });
  it("reads the temperature at a depth off the profile, between readings", async () => {
    const { tempAt } = await import("../src/lib/dashboard");
    const profile = [{ depth_ft: 0, temp_f: 47 }, { depth_ft: 40, temp_f: 45 }, { depth_ft: 60, temp_f: 40 }];
    expect(tempAt(profile, 0)).toBe(47);
    expect(tempAt(profile, 50)).toBe(42.5);
    expect(tempAt(profile, 80)).toBe(40);
    expect(tempAt([], 10)).toBeNull();
  });
});
