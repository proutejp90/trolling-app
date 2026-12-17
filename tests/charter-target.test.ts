import { describe, expect, test } from "vitest";
import { CHARTER_PICK_MONTHS, charterTarget, targetLine, type Usual, type UsualMonth } from "@/lib/charter";

// A port's usual months, written by hand: rates per 100 angler hours.
const month = (m: number, rates: Record<string, number>, shown = true): UsualMonth => ({
  month: m, hours: shown ? 4000 : 120, years: shown ? 10 : 1, shown,
  species: Object.entries(rates).map(([species, per100]) => ({ species, fish: per100 * 40, per100 })),
});
const U: Usual = {
  from_year: 2016, to_year: 2025,
  months: [
    month(3, { chinook: 1 }, false),
    month(4, { chinook: 2.1, lake_trout: 9.6, brown_trout: 0.4 }),
    month(5, { chinook: 11, coho: 30, lake_trout: 4.1 }),
    month(7, { chinook: 4.2, steelhead: 20, lake_trout: 12 }),
    month(8, { chinook: 14, lake_trout: 7.4 }),
    month(10, { chinook: 6, lake_trout: 6 }),
  ],
};

describe("the pre-picked fish from the charter logs (shoulder months only)", () => {
  test("the shoulder months are March to May and October", () => {
    expect(CHARTER_PICK_MONTHS).toEqual([3, 4, 5, 10]);
  });
  test("in a shoulder month with a rate, the target fish caught most per angler hour is picked", () => {
    expect(charterTarget(U, 4, "brown_trout")).toBe("lake_trout");
    expect(charterTarget(U, 5, "lake_trout")).toBe("chinook");
  });
  test("coho and steelhead are not targets, so they never win, however many were caught", () => {
    expect(charterTarget(U, 5, "lake_trout")).toBe("chinook");
  });
  test("a tie keeps the month's own fish", () => {
    expect(charterTarget(U, 10, "chinook")).toBe("chinook");
    expect(charterTarget({ ...U, months: [month(10, { chinook: 6, lake_trout: 6 })] }, 10, "lake_trout")).toBe("lake_trout");
  });
  test("summer keeps the month's fish even where lake trout lead", () => {
    expect(charterTarget(U, 7, "chinook")).toBe("chinook");
  });
  test("a month too thin to rate, a month with no trips, or no charter data at all keeps the month's fish", () => {
    expect(charterTarget(U, 3, "brown_trout")).toBe("brown_trout");
    expect(charterTarget(U, 11, "brown_trout")).toBe("brown_trout");
    expect(charterTarget(null, 4, "brown_trout")).toBe("brown_trout");
    expect(charterTarget({ ...U, months: [month(4, { coho: 3 })] }, 4, "brown_trout")).toBe("brown_trout");
  });
});

describe("the line under the picker", () => {
  test("a shoulder-month pick says why, against the next fish", () => {
    expect(targetLine(U, 4, "lake_trout")).toBe("In April, charter boats here caught more lake trout than Chinook: about 9.6 vs 2.1 per 100 angler hours.");
    expect(targetLine(U, 5, "chinook")).toBe("In May, charter boats here caught more Chinook than lake trout: about 11 vs 4.1 per 100 angler hours.");
  });
  test("with no other target fish logged, it says so", () => {
    expect(targetLine({ ...U, months: [month(4, { lake_trout: 3 })] }, 4, "lake_trout")).toBe("In April, charter boats here caught about 3 lake trout per 100 angler hours, and no Chinook or brown trout.");
  });
  test("in summer, when another target fish leads, a hint names it without switching", () => {
    expect(targetLine(U, 7, "chinook")).toBe("In July, charter boats here caught more lake trout than Chinook: about 12 vs 4.2 per 100 angler hours.");
  });
  test("in summer, when the fish shown leads, there is nothing to add", () => {
    expect(targetLine(U, 8, "chinook")).toBeNull();
  });
  test("a fish the angler picked that the boats rarely caught is compared with the leader", () => {
    expect(targetLine(U, 8, "brown_trout")).toBe("In August, charter boats here caught more Chinook than brown trout: about 14 vs none per 100 angler hours.");
  });
  test("a tie is not a lead", () => {
    expect(targetLine(U, 10, "chinook")).toBeNull();
    expect(targetLine(U, 10, "lake_trout")).toBeNull();
  });
  test("no line without a rate", () => {
    expect(targetLine(U, 3, "chinook")).toBeNull();
    expect(targetLine(U, 12, "brown_trout")).toBeNull();
    expect(targetLine(null, 4, "chinook")).toBeNull();
  });
});
