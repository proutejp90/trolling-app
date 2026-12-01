/** What the recap's share image holds (docs/VOICE-AND-RECAP.md, part 2, "Where it shows"). */
import { describe, expect, it } from "vitest";
import { shareLines } from "../src/lib/recap-share";

const facts = {
  port: "Ludington", date: "2026-08-10", hours: 3, passes: 5, hits: 3, landed: 2, lost: 1, landed_by_species: [{ species: "chinook", landed: 2 }],
  first_hit: "6:40 AM", last_hit: "7:50 AM", best_hour: { label: "7 AM", hits: 2 },
  groups: [{ key: "lure:Green Glow Dreamweaver Magnum", kind: "lure" as const, label: "Green Glow Dreamweaver Magnum", minutes: 100, passes: 3, hits: 3, hits_per_hour: 1.8 }],
  worked: ["lure:Green Glow Dreamweaver Magnum"], did_not: [], min_minutes: 45, conditions: null, probes: { readings: 0, break_ft: null }, plan: null,
  earlier_at_port: { trips: 0, passes: 0, hits: 0 },
};

describe("the share image", () => {
  it("holds the headline, the totals and the port by default: no position, no times, no lure names", () => {
    const s = shareLines({ headline: "Spoons on the port rigger did the work" }, facts, { lures: false, times: false });
    expect(s).toEqual({ title: "Spoons on the port rigger did the work", lines: ["Ludington · Aug 10, 2026", "3 hits · 2 landed · 3 hours"] });
    expect(JSON.stringify(s)).not.toMatch(/6:40|Green Glow|43\.|86\./);
  });
  it("a headline that names a lure is replaced while lure names are off", () => {
    expect(shareLines({ headline: "Green Glow Dreamweaver Magnum was hot" }, facts, { lures: false, times: false }).title).toBe("A day at Ludington");
  });
  it("lure names and times appear only when the angler switches them on", () => {
    const s = shareLines({ headline: "Green Glow Dreamweaver Magnum was hot" }, facts, { lures: true, times: true });
    expect(s.title).toBe("Green Glow Dreamweaver Magnum was hot");
    expect(s.lines).toContain("Hits from 6:40 AM to 7:50 AM");
    expect(s.lines).toContain("Best: Green Glow Dreamweaver Magnum, 3 hits");
  });
});
