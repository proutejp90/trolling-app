/** The DNR report parsers, on the two bulletins the spec names, saved as recorded. No network. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBulletin, parseReportList, reportDate } from "../src/server/sources/dnr";

const fixture = (path: string) => JSON.parse(readFileSync(`fixtures/reports/dnr/${path}.json`, "utf8")).body as string;

describe("report list", () => {
  it("reads the date out of a report's subject", () => {
    expect(reportDate("Weekly Fishing Report: August 19, 2026")).toBe("2026-08-19");
    expect(reportDate("Weekly Fishing Report - July 8, 2026")).toBe("2026-07-08");
    expect(reportDate("Weekly Fishing Report: Smarch 3, 2026")).toBeNull();
    expect(reportDate("Free fishing weekend")).toBeNull();
  });

  it("lists the reports newest first, with each bulletin's address", () => {
    const list = parseReportList(fixture("list"));
    expect(list.length).toBeGreaterThan(40);
    expect(list[0]).toEqual({ subject: "Weekly Fishing Report: November 4, 2026", report_date: "2026-11-04", id: "MIDNR-431a214", url: "https://content.govdelivery.com/bulletins/gd/MIDNR-431a214" });
    expect(list.find((r) => r.report_date === "2026-08-19")?.id).toBe("MIDNR-425abbc");
    expect(list.find((r) => r.report_date === "2026-07-15")?.id).toBe("MIDNR-420a592");
    expect([...list].sort((a, b) => b.report_date.localeCompare(a.report_date))).toEqual(list);
    for (const r of list) expect(r.url).not.toContain("?"); // the widget's tracking tag is dropped
  });

  it("gives nothing for an answer it cannot read", () => {
    expect(parseReportList("")).toEqual([]);
    expect(parseReportList("GDWidgets[0].update(oops);")).toEqual([]);
    expect(parseReportList('GDWidgets[0].update([{"subject":"Weekly Fishing Report: May 6, 2026","href":"https://example.com/x"}]);')).toEqual([]);
  });
});

describe("bulletin", () => {
  const aug = parseBulletin(fixture("bulletin/MIDNR-425abbc")), jul = parseBulletin(fixture("bulletin/MIDNR-420a592"));
  const place = (b: typeof aug, name: string) => b.places.find((p) => p.place === name);

  it("splits the August 19 report into one paragraph per place, under its region", () => {
    expect(aug.title).toBe("Weekly Fishing Report: August 19, 2026");
    expect([...new Set(aug.places.map((p) => p.region))]).toEqual(["Southeast Lower Peninsula", "Southwest Lower Peninsula", "Northeast Lower Peninsula", "Northwest Lower Peninsula", "Upper Peninsula"]);
    expect(place(aug, "Muskegon")).toEqual({
      region: "Southwest Lower Peninsula", place: "Muskegon",
      text: "Boat anglers caught fair numbers of Chinook salmon along with some coho salmon and steelhead. The best action was 50 to 100 feet down in 90 to 170 feet of water. Glow spoons and glow plugs worked well. Boat anglers targeted 90 to 120 feet of water range at first light. Early morning was more productive than the evening. Pier anglers caught a few freshwater drum, with no salmon reported from the piers.",
    });
    // The colon sits inside the bold here and outside it for Muskegon: both are read.
    expect(place(aug, "Grand Haven")!.text).toMatch(/^Boat anglers found decent numbers of salmon 55 to 100 feet down in 90 to 120 feet of water\./);
    expect(place(aug, "Leland")!.text).toMatch(/130 to 300 feet/);
  });

  it("splits the July 15 report the same way", () => {
    expect(place(jul, "Ludington")!.text).toMatch(/straight out from the pier heads in 60 to 100 feet of water.*25 to 60 feet down/);
    expect(place(jul, "Muskegon")!.text).toMatch(/100 feet/);
    expect(jul.places.length).toBeGreaterThan(15);
  });

  it("keeps no markup, links or navigation", () => {
    for (const p of [...aug.places, ...jul.places]) {
      expect(p.text).not.toMatch(/[<>]|&nbsp;|Back to top/);
      expect(p.place).not.toMatch(/[:<>]/);
    }
  });

  it("reads nothing from a page that is not a report", () => {
    expect(parseBulletin("<html><body><p>Hello</p></body></html>").places).toEqual([]);
  });
});
