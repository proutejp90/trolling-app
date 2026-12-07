/** The walleye lures added from the owner's files of 1 December 2026 (seed/walleye/README-WALLEYE-SEED.md; docs/LAKES-WALLEYE-SPEC.md, section 5). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/server/jobs/base-colors";
import { diveFtInNote, makerName, mergeCatalogCsv } from "../src/server/jobs/catalog-csv";
import { planCatalog } from "../src/server/jobs/catalog-seed";

const catalog = JSON.parse(readFileSync("seed/catalog/catalog.json", "utf8"));
const read = (f: string) => readFileSync(`seed/walleye/${f}`, "utf8");
const WALLEYE_ONLY = ["crankbait", "crawler_harness"];

describe("reading the walleye files", () => {
  const out = mergeCatalogCsv({ approved: null, patterns: [], makers: [] }, read("walleye_models_sizes.csv"), read("walleye_colorways.csv"), "2026-12-01", { target: "walleye" });
  const model = (name: string) => out.file.makers.flatMap((m) => m.models).find((m) => m.name === name)!;

  it("adds the six models that have colours, marked for walleye, and leaves out the five that have none", () => {
    expect(out.problems).toEqual([]);
    expect(out.counts).toMatchObject({ makers: 5, models: 6, sizes: 8, colorways: 395 });
    expect(out.file.makers.flatMap((m) => m.models).every((m) => m.target === "walleye")).toBe(true);
    expect(out.notes.filter((n) => n.includes("is left out")).length).toBe(5);
  });

  it("files a crankbait as a crankbait with its body style and the deepest dive its rows state", () => {
    expect(model("Walleye Deep Diver")).toMatchObject({ lure_type: "crankbait", body_style: "deep_diver", max_dive_ft: 27 });
    expect(model("800 Series Deep Diver")).toMatchObject({ lure_type: "crankbait", body_style: "banana", max_dive_ft: 28 });
    // Three sizes: 16, 19 and 20 ft.
    expect(model("Down Deep Husky Jerk")).toMatchObject({ max_dive_ft: 20 });
    expect(model("Silver Streak Mini")).toMatchObject({ lure_type: "spoon" });
    expect(model("Silver Streak Mini").max_dive_ft).toBeUndefined();
  });

  it("reads a dive depth only where the note states one", () => {
    expect(diveFtInNote("Trolls to 27 ft. Three #4 trebles")).toBe(27);
    expect(diveFtInNote("Runs 7 to 16 ft. Two #5 trebles. Suspending")).toBe(16);
    expect(diveFtInNote("Swims 9 to 11 ft")).toBe(11);
    expect(diveFtInNote("6-3/16 in with bill. Trolls to 28 ft.")).toBe(28);
    expect(diveFtInNote("Smallest Silver Streak. Brass.")).toBeNull();
    expect(diveFtInNote(undefined)).toBeNull();
  });
});

describe("the walleye lures in the catalog file", () => {
  const plan = planCatalog(catalog);
  const models = (catalog.makers as { name: string; models: { name: string; lure_type: string; target?: string; is_generic?: boolean; blade_style?: string; colorways: { name: string }[]; sizes: { label: string }[] }[] }[])
    .flatMap((k) => k.models.map((m) => ({ ...m, maker: k.name })));

  it("the file still loads with nothing wrong", () => {
    expect(plan.problems).toEqual([]);
  });

  it("holds every colour in the owner's file, under its maker and model", () => {
    for (const row of parseCsv(read("walleye_colorways.csv"))) {
      const m = models.find((x) => x.maker === row.maker && x.name === row.model);
      expect(m, `${row.maker} ${row.model}`).toBeDefined();
      expect(m!.colorways.some((c) => c.name.toLowerCase() === makerName(row.maker_color_name!).name.toLowerCase()), `${row.model}: ${row.maker_color_name}`).toBe(true);
    }
  });

  it("holds none of the colours the owner's file sets aside", () => {
    for (const row of parseCsv(read("walleye_colorways_excluded.csv"))) {
      const m = models.find((x) => x.maker === row.maker && x.name === row.model);
      const names = [row.retailer_color_name!, makerName(row.retailer_color_name!).name].map((n) => n.toLowerCase());
      expect(m?.colorways.some((c) => names.includes(c.name.toLowerCase())) ?? false, `${row.model}: ${row.retailer_color_name}`).toBe(false);
    }
  });

  it("every crankbait and crawler harness size is a walleye size, and so are the three small spoons", () => {
    const walleye = plan.sizes.filter((s) => s.target === "walleye").map((s) => `${s.maker} ${s.model}`);
    for (const m of plan.models.filter((x) => WALLEYE_ONLY.includes(x.lure_type))) expect(walleye, m.name).toContain(`${m.maker} ${m.name}`);
    expect([...new Set(walleye)].sort()).toEqual([
      "Bandit Lures Walleye Deep Diver", "Generic Crawler harness, Colorado blade", "Generic Crawler harness, Indiana blade", "Generic Crawler harness, Smile blade", "Generic Crawler harness, Willow blade",
      "Moonshine Lures Walleye Spoon", "Rapala Down Deep Husky Jerk", "Reef Runner 800 Series Deep Diver", "Wolverine Tackle Silver Streak Jr.", "Wolverine Tackle Silver Streak Mini",
    ]);
  });

  it("no lure that was in the catalog before became a walleye lure", () => {
    const before = ["Dreamweaver", "Michigan Stinger", "Silver Streak", "Luhr Jensen", "Silver Horde", "Bay Rat Lures", "Yakima Bait", "Cotton Cordell", "Pro-Troll", "Howie Tackle", "A-TOM-MIK"];
    expect(plan.sizes.filter((s) => before.includes(s.maker)).every((s) => s.target === "salmon_trout")).toBe(true);
    expect(plan.sizes.filter((s) => s.maker === "Rapala" && s.model === "Jointed").every((s) => s.target === "salmon_trout")).toBe(true);
    expect(plan.sizes.filter((s) => s.maker === "Moonshine Lures" && s.model !== "Walleye Spoon").every((s) => s.target === "salmon_trout")).toBe(true);
  });

  it("a crawler harness is generic, one a blade style, with the colours the owner's file names", () => {
    const harnesses = plan.models.filter((m) => m.lure_type === "crawler_harness");
    expect(harnesses.map((m) => m.blade_style).sort()).toEqual(["colorado", "indiana", "smile", "willow"]);
    expect(harnesses.every((m) => m.is_generic && m.maker === "Generic" && m.bait === "crawler")).toBe(true);
    for (const m of models.filter((x) => x.lure_type === "crawler_harness")) expect(m.colorways.map((c) => c.name)).toEqual(["Red blade, red beads", "Black blade, black beads", "Watermelon", "Purple/Black"]);
  });

  it("the loader refuses a crankbait marked for salmon and trout, a blade on a spoon, and a harness with no size", () => {
    const file = (model: object) => ({ approved: null, patterns: [], makers: [{ name: "Test Maker", models: [model] }] });
    expect(planCatalog(file({ name: "Crank", lure_type: "crankbait", sizes: [{ label: "4 in", target: "salmon_trout" }] })).problems.join(" ")).toContain("is a walleye lure");
    expect(planCatalog(file({ name: "Spoon", lure_type: "spoon", blade_style: "colorado", sizes: [{ label: "Std" }] })).problems.join(" ")).toContain("only a crawler harness");
    expect(planCatalog(file({ name: "Spoon", lure_type: "spoon", max_dive_ft: 10, sizes: [{ label: "Std" }] })).problems.join(" ")).toContain("only a crankbait");
    expect(planCatalog(file({ name: "Harness", lure_type: "crawler_harness" })).problems.join(" ")).toContain("needs a size");
    const ok = planCatalog(file({ name: "Crank", lure_type: "crankbait", lip: "deep", max_dive_ft: 27, sizes: [{ label: "4 in" }] }));
    expect(ok.problems).toEqual([]);
    expect(ok.sizes[0]).toMatchObject({ target: "walleye" });
    expect(planCatalog(file({ name: "Small", lure_type: "spoon", sizes: [{ label: "Std" }, { label: "Jr.", target: "walleye" }] })).sizes.map((s) => s.target)).toEqual(["salmon_trout", "walleye"]);
  });
});
