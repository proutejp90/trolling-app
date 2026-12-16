/** Home's season card: which fish, bars, Peak, the sentence and the thin month (docs/SEASON-CARD.md). */
import { describe, expect, it } from "vitest";
import charterMonths from "../seed/charter/charter-months.json";
import type { CharterMonth } from "../src/lib/charter";
import { SEASON_CREDIT, SEASON_DEFAULTS, seasonCards, seasonCurve, seasonMeter, seasonMonth, seasonRibbon, seasonRowLabel, seasonSummary, type SeasonCard } from "../src/lib/season-card";

const all = charterMonths as CharterMonth[];
const cardsFor = (port: string) => seasonCards(all.filter((r) => r.port === port), SEASON_DEFAULTS);
const rows = (c: SeasonCard | undefined) => (c?.state === "normal" ? c.rows.map((r) => [r.name, Math.round(r.rate), r.peak]) : c?.state);

describe("the spec's worked examples (2016 to 2025, kept fish per 100 charter angler hours)", () => {
  it("Grand Haven, May", () => {
    expect(rows(cardsFor("Grand Haven")?.get(5))).toEqual([["Chinook", 25, true], ["Coho", 7, false], ["Lake trout", 4, false]]);
  });
  it("St. Joseph, April", () => {
    expect(rows(cardsFor("St. Joseph")?.get(4))).toEqual([["Coho", 41, true], ["Lake trout", 6, false], ["Chinook", 4, false]]);
  });
  it("Leland, June", () => {
    // 31.5 per 100 hours, which the spec rounds to 31: the unrounded rate is just under it.
    const c = cardsFor("Leland")?.get(6);
    expect(c?.state === "normal" && c.rows.map((r) => [r.name, r.peak])).toEqual([["Lake trout", true], ["Chinook", false]]);
    expect(c?.state === "normal" && Math.abs(c.rows[0]!.rate - 31) < 1).toBe(true);
  });
  it("Ludington, August", () => {
    expect(rows(cardsFor("Ludington")?.get(8))).toEqual([["Chinook", 19, true], ["Coho", 7, true], ["Lake trout", 4, false], ["Steelhead", 4, false]]);
  });
  it("December at every port is the thin month, with the months charters usually run", () => {
    for (const port of [...new Set(all.map((r) => r.port))]) {
      const c = cardsFor(port)?.get(12);
      expect(c?.state, port).toBe("thin");
    }
    expect(cardsFor("Grand Haven")?.get(12)).toMatchObject({ state: "thin", line: "Too few charter trips in December to say.", run: "Charters here usually run April to October." });
  });
  it("59 of the 87 port-months with any charter hours qualify", () => {
    let n = 0;
    for (const port of [...new Set(all.map((r) => r.port))]) for (const c of cardsFor(port)!.values()) if (c.state === "normal") n++;
    expect(n).toBe(59);
  });
  it("the window is stored with the card", () => {
    expect(cardsFor("Grand Haven")?.get(5)).toMatchObject({ from_year: 2016, to_year: 2025 });
  });
});

/** A made-up port: ten years of the same months, so each month's rate is exact. */
function port(months: Record<number, Record<string, number>>, hours = 200): CharterMonth[] {
  const out: CharterMonth[] = [];
  for (let year = 2016; year <= 2025; year++) {
    for (const [m, fish] of Object.entries(months)) {
      out.push({ port: "Testport", year, month: Number(m), hours, catch: Object.fromEntries(Object.entries(fish).map(([s, per100]) => [s, { kept: (per100 * hours) / 100, released: 99 }])) });
    }
  }
  return out;
}
const card = (months: Record<number, Record<string, number>>, m: number) => seasonCards(port(months), SEASON_DEFAULTS)!.get(m)!;

describe("rules", () => {
  it("counts kept fish only, not released", () => {
    const c = card({ 6: { chinook: 10 } }, 6);
    expect(c.state === "normal" && c.rows[0]!.rate).toBeCloseTo(10);
  });
  it("a fish shows at 2 per 100 hours this month and 3 in some month; under either, it is left off", () => {
    const c = card({ 6: { chinook: 10, coho: 2, steelhead: 1.9, brown_trout: 2.5 }, 7: { chinook: 10, coho: 3, brown_trout: 2.9 } }, 6);
    expect(rows(c)).toEqual([["Chinook", 10, true], ["Coho", 2, false]]);
  });
  it("shows at most four fish, highest first", () => {
    const c = card({ 6: { chinook: 5, coho: 9, steelhead: 7, lake_trout: 4, brown_trout: 3 } }, 6);
    expect(c.state === "normal" && c.rows.map((r) => r.name)).toEqual(["Coho", "Steelhead", "Chinook", "Lake trout"]);
  });
  it("bars are scaled to the top fish on this card", () => {
    const c = card({ 6: { chinook: 20, coho: 5 } }, 6);
    expect(c.state === "normal" && c.rows.map((r) => r.bar)).toEqual([1, 0.25]);
  });
  it("Peak is at 85% of the fish's own best month: 8.5 against 10 is Peak, 8.4 is not", () => {
    expect(rows(card({ 6: { chinook: 8.5 }, 7: { chinook: 10 } }, 6))).toEqual([["Chinook", 9, true]]);
    expect(rows(card({ 6: { chinook: 8.4 }, 7: { chinook: 10 } }, 6))).toEqual([["Chinook", 8, false]]);
  });
  it("a month under the floors is thin; a month with no trips at all is thin too", () => {
    expect(seasonCards(port({ 6: { chinook: 10 } }, 99), SEASON_DEFAULTS)).toBeNull();
    expect(card({ 6: { chinook: 10 }, 7: { chinook: 9 } }, 1)).toMatchObject({ state: "thin", line: "Too few charter trips in January to say.", run: "Charters here usually run June to July." });
  });
  it("a port with no month that qualifies has no card", () => {
    expect(seasonCards([], SEASON_DEFAULTS)).toBeNull();
  });
});

describe("the sentence: first match wins", () => {
  const s = (months: Record<number, Record<string, number>>, m: number) => { const c = card(months, m); return c.state === "normal" ? c.sentence : "thin"; };
  it("1: the top fish is Peak", () => {
    expect(s({ 6: { chinook: 10, coho: 3 }, 7: { chinook: 9, coho: 6 } }, 6)).toBe("Best chinook month of the year here.");
  });
  it("2: another fish shown is Peak", () => {
    expect(s({ 6: { chinook: 5, coho: 3 }, 7: { chinook: 10, coho: 3 } }, 6)).toBe("Coho is at its best here this month.");
  });
  it("3: the top fish's rate next month is at least 1.3 times this month's", () => {
    expect(s({ 5: { lake_trout: 6.5 }, 6: { lake_trout: 4 }, 7: { lake_trout: 8.45 } }, 6)).toBe("Lake trout usually picks up in July.");
  });
  it("4: next month is 0.7 times or less", () => {
    expect(s({ 6: { chinook: 7 }, 7: { chinook: 10 }, 8: { chinook: 4.9 } }, 7)).toBe("Best chinook month of the year here.");
    expect(s({ 5: { chinook: 10 }, 6: { chinook: 7 }, 7: { chinook: 4.9 } }, 6)).toBe("Chinook usually tapers off after June.");
  });
  it("5: none of the above, no sentence", () => {
    expect(s({ 5: { chinook: 10 }, 6: { chinook: 7 }, 7: { chinook: 7 } }, 6)).toBeNull();
  });
  it("a next month that doesn't qualify is not compared", () => {
    const thinNext = [...port({ 5: { chinook: 10 }, 6: { chinook: 7 } }), ...port({ 7: { chinook: 1 } }, 50)];
    const c = seasonCards(thinNext, SEASON_DEFAULTS)!.get(6)!;
    expect(c.state === "normal" && c.sentence).toBeNull();
  });
  it("December's next month is January", () => {
    expect(s({ 1: { brown_trout: 20 }, 11: { brown_trout: 21 }, 12: { brown_trout: 10 } }, 12)).toBe("Brown trout usually picks up in January.");
  });
});

describe("seasonRowLabel", () => {
  it("one accessible name with the whole meaning", () => {
    expect(seasonRowLabel({ species: "chinook", name: "Chinook", rate: 25.4, bar: 1, peak: true })).toBe("Chinook, about 25 kept per 100 charter angler hours, peak month.");
    expect(seasonRowLabel({ species: "lake_trout", name: "Lake trout", rate: 3.5, bar: 0.1, peak: false })).toBe("Lake trout, about 4 kept per 100 charter angler hours.");
  });
});

describe("the card's month and credit", () => {
  it("speaks for the day Home is showing", () => {
    expect(seasonMonth("2026-05-14")).toBe(5);
    expect(seasonMonth(null, new Date(2026, 11, 16))).toBe(12);
  });
  it("the credit line is the DNR's wording, character for character, then ours", () => {
    expect(SEASON_CREDIT[0]).toBe("Data derived from the Michigan Department of Natural Resources.");
    expect(SEASON_CREDIT[1]).toBe("Bars and ratings are Waypoint's calculations.");
  });
});

describe("option C's pictures", () => {
  it("the card carries the top fish's rate in each charter month, for its season curve", () => {
    const c = cardsFor("Grand Haven")?.get(5);
    expect(c?.state === "normal" && c.season.map((p) => p.month)).toEqual([4, 5, 6, 7, 8, 9, 10]);
    expect(c?.state === "normal" && c.season.map((p) => Math.round(p.rate))).toEqual([13, 25, 12, 13, 14, 11, 10]);
  });
  it("the thin card carries the months charters usually run, for its ribbon", () => {
    expect(cardsFor("Grand Haven")?.get(12)).toMatchObject({ state: "thin", months: [4, 5, 6, 7, 8, 9, 10] });
  });
  it("a card with no fish to show has no season", () => {
    const c = card({ 6: { chinook: 1 }, 7: { chinook: 9 } }, 6);
    expect(c.state === "normal" && c.rows).toEqual([]);
    expect(c.state === "normal" && c.season).toEqual([]);
  });
});

describe("the shapes", () => {
  const season = [{ month: 4, rate: 13.4 }, { month: 5, rate: 25.4 }, { month: 6, rate: 12.4 }];
  it("the curve: one point a month, the highest at the top, zero on the base line, this month marked", () => {
    const c = seasonCurve(season, 5);
    expect(c.ticks.map((t) => t.month)).toEqual([4, 5, 6]);
    expect(c.line.startsWith("M")).toBe(true);
    expect(c.now!.y).toBe(c.top);
    expect(c.area.endsWith("Z")).toBe(true);
    expect(c.now!.x).toBeCloseTo(c.width / 2);
  });
  it("a month off the curve has no mark", () => {
    expect(seasonCurve(season, 9).now).toBeNull();
  });
  it("the meter: five steps against the top fish, at least one", () => {
    expect([1, 0.8, 0.61, 0.27, 0.01].map(seasonMeter)).toEqual([5, 4, 4, 2, 1]);
  });
  it("the ribbon: the run as one bar across its months, now at its own month", () => {
    const r = seasonRibbon([5, 6, 7, 8, 9], 10);
    expect(r.run!.x).toBeCloseTo((r.width / 12) * 4 + 2);
    expect(r.now).toBeCloseTo((r.width / 12) * 9.5);
    expect(r.ticks.filter((t) => t.lit).map((t) => t.month)).toEqual([5, 6, 7, 8, 9]);
  });
  it("the curve's words for a screen reader", () => {
    expect(seasonSummary("Chinook", season, 5)).toBe("Chinook through the charter season, kept per 100 angler hours: April about 13, May about 25 (this month), June about 12.");
  });
});
