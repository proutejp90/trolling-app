/** The catches page's charter season and its depth chart (docs/SEASON-CARD.md, "Full season"; docs/CATCHES-DNR.md). */
import { describe, expect, it } from "vitest";
import charterMonths from "../seed/charter/charter-months.json";
import type { CharterMonth } from "../src/lib/charter";
import { SEASON_DEFAULTS, fullSeason, seasonPath } from "../src/lib/season-card";
import { rateText } from "../src/components/catches/charter-season";
import { depthHeadline, depthScale, lakeBands } from "../src/components/catches/dnr-season";

const all = charterMonths as CharterMonth[];
const at = (port: string) => fullSeason(all.filter((r) => r.port === port), SEASON_DEFAULTS)!;
const r1 = (n: number) => Math.round(n * 10) / 10;

function port(months: Record<number, Record<string, number>>, hours = 200): CharterMonth[] {
  const out: CharterMonth[] = [];
  for (let year = 2016; year <= 2025; year++) for (const [m, fish] of Object.entries(months)) {
    out.push({ port: "Testport", year, month: Number(m), hours, catch: Object.fromEntries(Object.entries(fish).map(([s, per100]) => [s, { kept: (per100 * hours) / 100, released: 99 }])) });
  }
  return out;
}

describe("the whole charter season, kept fish, on the season card's rules", () => {
  it("Leland: May to September, lake trout then chinook drawn, the other three in the table only", () => {
    const f = at("Leland");
    expect(f.months).toEqual([5, 6, 7, 8, 9]);
    expect(f.fish.map((x) => [x.name, x.shown])).toEqual([["Lake trout", true], ["Chinook", true], ["Coho", false], ["Steelhead", false], ["Brown trout", false]]);
    expect(f.fish[0]!.rates.map(r1)).toEqual([33.7, 31.5, 28.2, 17.8, 21.2]);
    expect(f.fish[1]!.best).toBe(8);
    expect(f.fish[0]!.peaks).toEqual([5, 6]);
    expect(f.fish[2]!.peaks).toEqual([]);
    expect(f).toMatchObject({ from_year: 2016, to_year: 2025 });
  });
  it("each month's line is the season card's sentence", () => {
    expect(at("Grand Haven").lines[5]).toBe("Best chinook month of the year here.");
    expect(at("Leland").lines[8]).toBe("Chinook is at its best here this month.");
    expect(at("Leland").lines[7]).toBe("Lake trout usually tapers off after July.");
  });
  it("a month with no sentence says which fish is kept most", () => {
    expect(at("Leland").lines[9]).toBe("Lake trout is the most kept fish here in September.");
  });
  it("counts kept fish only; months under the floors are left out", () => {
    const f = fullSeason([...port({ 6: { chinook: 10 }, 7: { chinook: 5 } }), ...port({ 8: { chinook: 50 } }, 50)], SEASON_DEFAULTS)!;
    expect(f.months).toEqual([6, 7]);
    expect(f.fish[0]!.rates).toEqual([10, 5]);
    expect(f.fish[0]!.peaks).toEqual([6]);
  });
  it("a port with no month that qualifies has no season", () => {
    expect(fullSeason(port({ 6: { chinook: 10 } }, 50), SEASON_DEFAULTS)).toBeNull();
    expect(fullSeason([], SEASON_DEFAULTS)).toBeNull();
  });
  it("the curve: one point a month, the best at the top, zero on the base", () => {
    const p = seasonPath([0, 5, 10], 10, 120, 56);
    expect(p.pts.map((x) => x.x)).toEqual([20, 60, 100]);
    expect(p.pts.map((x) => x.y)).toEqual([48, 28, 8]);
    expect(p.line.startsWith("M20,48 C")).toBe(true);
    expect(p.area.endsWith("L100,48 L20,48 Z")).toBe(true);
  });
  it("the table's numbers: whole from 10, one decimal under, <0.1 for a trace, 0 for none", () => {
    expect([33.73, 9.56, 0.04, 0].map(rateText)).toEqual(["34", "9.6", "<0.1", "0"]);
  });
});

describe("the depth chart and the lake today", () => {
  const rep = (down: [number, number] | null, water: [number, number] | null) => ({ report_date: "2026-10-28", text: null, down: down && { min: down[0], max: down[1] }, water: water && { min: water[0], max: water[1] } });
  it("a scale to the deepest number in 50s, ticks every 100 past 200 ft", () => {
    expect(depthScale([rep([80, 100], [100, 105]), rep([60, 125], [150, 300])] as never)).toEqual({ scale: 300, ticks: [0, 100, 200, 300] });
    expect(depthScale([rep([0, 50], [50, 110])] as never)).toEqual({ scale: 150, ticks: [0, 50, 100, 150] });
  });
  it("the headline says the report's depths in words", () => {
    expect(depthHeadline(rep([80, 100], [100, 105]) as never)).toBe("80 to 100 ft down, in 100 to 105 ft of water");
    expect(depthHeadline(rep(null, [120, 120]) as never)).toBe("No depth down given, in 120 ft of water");
  });
  it("warm above the modeled break, cold below; none with no break", () => {
    expect(lakeBands({ surface_f: 46, break_ft: 80, bottom_ft: 123 } as never)).toEqual([
      { kind: "warm", label: "Warm · 0 to 80 ft", from: 0, to: 80 }, { kind: "cold", label: "Cold · 80 to 123 ft", from: 80, to: 123 }]);
    expect(lakeBands({ surface_f: 40, break_ft: null, bottom_ft: 123 } as never)).toBeNull();
  });
});
