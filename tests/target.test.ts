import { describe, expect, it } from "vitest";
import { defaultTarget } from "@/lib/target";

describe("the target picked by month", () => {
  it("brown trout from November to April, lake trout in May, Chinook from June to October", () => {
    const byMonth = Array.from({ length: 12 }, (_, i) => defaultTarget(`2026-${String(i + 1).padStart(2, "0")}-15`));
    expect(byMonth).toEqual(["brown_trout", "brown_trout", "brown_trout", "brown_trout", "lake_trout", "chinook", "chinook", "chinook", "chinook", "chinook", "brown_trout", "brown_trout"]);
  });
  it("turns over on the first of the month", () => {
    expect(defaultTarget("2026-04-30")).toBe("brown_trout");
    expect(defaultTarget("2026-05-01")).toBe("lake_trout");
    expect(defaultTarget("2026-05-31")).toBe("lake_trout");
    expect(defaultTarget("2026-06-01")).toBe("chinook");
    expect(defaultTarget("2026-10-31")).toBe("chinook");
    expect(defaultTarget("2026-11-01")).toBe("brown_trout");
  });
});
