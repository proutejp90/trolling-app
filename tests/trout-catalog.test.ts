/** The trout body baits and dodger added from the owner's CSV files (docs/TROUT-CATALOG.md). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mergeBaseColors, readRows } from "../src/server/jobs/base-colors";
import { makerName, mergeCatalogCsv, retailerOf } from "../src/server/jobs/catalog-csv";
import { colorSummary, planCatalog } from "../src/server/jobs/catalog-seed";

const catalog = JSON.parse(readFileSync("seed/catalog/catalog.json", "utf8"));
const read = (f: string) => readFileSync(`seed/catalog/trout/${f}`, "utf8");
const TROUT = new Set(["Bay Rat Lures/Short Shallow Diver", "Yakima Bait/Mag Lip", "Luhr Jensen/Jensen Dodger", "Cotton Cordell/Wally Diver", "Rapala/Jointed (J-11)"]);
const plan = planCatalog(catalog);
const trout = plan.colorways.filter((c) => TROUT.has(`${c.maker}/${c.model}`));

describe("reading the CSV files", () => {
  const empty = { approved: null, patterns: [], makers: [{ name: "Luhr Jensen", models: [{ name: "J-Plug", lure_type: "plug", sizes: [{ label: "#4" }], colorways: [] }] }] };
  const models = "maker,model,lure_type,body_style,size_label,length_in,weight_oz,notes,source_url\nLuhr Jensen,Jensen Dodger,attractor,dodger,2/0,5.81,,,https://www.fishusa.com/x\nRapala,Jointed (J-11),plug,stickbait,J-11,4.375,0.3125,,https://www.cabelas.ca/y\nRapala,Jointed (J-11),plug,stickbait,J-9,3.5,0.25,,https://www.cabelas.ca/y\nYakima Bait,Spin-N-Glo,spin_body,,Size 0,1.375,,,https://www.sportsmans.com/z\n";
  const colors = "maker,model,maker_color_name,shared_pattern,color_words_in_name,base_color_OWNER_TO_FILL,photo_url,photo_source_type,photo_rights_status,source_url,retailer_item_or_maker_code,review_status\n"
    + "Luhr Jensen,Jensen Dodger,Exclusive Color - Chrome,,,,https://cdn11.bigcommerce.com/a.jpg,retailer,unverified,https://www.fishusa.com/x,,needs_review\n"
    + "Rapala,Jointed (J-11),Blue,,blue,,,,,https://discounttackle.com/p,J11-B,needs_review\n";
  const out = mergeCatalogCsv(empty, models, colors, "2026-11-30");

  it("adds to a maker already in the file, a dodger as a dodger, and every size unconfirmed", () => {
    expect(out.problems).toEqual([]);
    expect(out.file.makers.map((m) => m.name)).toEqual(["Luhr Jensen", "Rapala"]);
    const dodger = out.file.makers[0]!.models[1]!;
    expect(dodger).toMatchObject({ name: "Jensen Dodger", lure_type: "attractor", attractor_kind: "dodger", body_style: "dodger", sizes: [{ label: "2/0", length_in: 5.81, verified: false }] });
    expect(out.file.makers[1]!.models[0]).toMatchObject({ body_style: "stickbait", colors_in_every_size_verified: false });
  });
  it("takes a retailer's exclusive label off the name and marks the colour exclusive to that shop, with the shop credited for its photo", () => {
    expect(out.file.makers[0]!.models[1]!.colorways![0]).toEqual({
      name: "Chrome", edition: "exclusive", exclusive_to: "FishUSA", source_url: "https://www.fishusa.com/x", checked_on: "2026-11-30",
      photo: { url: "https://cdn11.bigcommerce.com/a.jpg", source_type: "retailer", credit: "FishUSA" },
    });
  });
  it("puts a maker's part number on the size it names, and leaves out a lure type the catalog does not hold", () => {
    expect(out.file.makers[1]!.models[0]!.colorways![0]).toMatchObject({ name: "Blue", part_numbers: { "J-11": "J11-B" } });
    expect(out.notes).toEqual(["Yakima Bait Spin-N-Glo is left out: its lure type, spin_body, is not one the catalog holds."]);
    expect(out.file.makers.some((m) => m.models.some((x) => x.name === "Spin-N-Glo"))).toBe(false);
  });
  it("knows the shops by address, and running it again adds nothing", () => {
    expect([retailerOf("https://www.fishusa.com/q"), retailerOf("https://discounttackle.com/q"), retailerOf("https://example.com")]).toEqual(["FishUSA", "Discount Tackle", null]);
    expect(makerName("Exclusive Color - Gremlin")).toEqual({ name: "Gremlin", exclusive: true });
    expect(mergeCatalogCsv(out.file, models, colors, "2026-11-30").counts).toEqual({ makers: 0, models: 0, sizes: 0, colorways: 0, photos: 0 });
  });
});

describe("the catalog file with the trout lures", () => {
  it("is what the files give: running both steps again changes nothing", () => {
    const again = mergeCatalogCsv(catalog, read("trout_models_sizes.csv"), read("trout_colorways.csv"), "2026-11-30");
    expect(again.counts.colorways).toBe(0);
    const rows = [...readRows(readFileSync("seed/catalog/base_colors_proposed.csv", "utf8")), ...readRows(read("trout_base_colors_proposed.csv"))];
    expect(mergeBaseColors(catalog, rows).file).toEqual(catalog);
  });
  it("holds 171 trout colours, 160 with a photo link, every one with a proposed base colour", () => {
    expect(plan.problems).toEqual([]);
    expect(trout).toHaveLength(171);
    const photos = plan.photos.filter((p) => p.colorway && TROUT.has(`${p.maker}/${p.model}`));
    expect(photos).toHaveLength(160);
    expect(photos.every((p) => /^https:\/\/cdn11\.bigcommerce\.com\/.+\/1280w\/.+\.jpg$/.test(p.url!) && p.source_type === "retailer" && p.credit === "FishUSA" && p.rights_status === "unverified")).toBe(true);
    const pattern = new Map(plan.patterns.map((p) => [p.canonical_name, p]));
    expect(trout.every((c) => c.pattern && pattern.get(c.pattern)?.base_color)).toBe(true);
  });
  it("approved by the owner, all can be recommended, on the colour of the side and not a word in the name", () => {
    const pattern = new Map(plan.patterns.map((p) => [p.canonical_name, p]));
    expect(trout.every((c) => pattern.get(c.pattern!)!.review_status === "reviewed")).toBe(true);
    // Wally Diver "Chrome Blue" is a chrome body: silver, as approved, not the blue its name says.
    expect(trout.filter((c) => c.base_color_override)).toEqual([]);
    expect(pattern.get(trout.find((c) => c.maker_color_name === "Chrome Blue")!.pattern!)!.base_color).toBe("silver");
    expect(colorSummary(plan)).toMatchObject({ patterns_proposed: 0, colors_proposed: 0, colors_recommendable: 294 + 166 + 139 }); // + the flies of 2 December and the walleye lures of 7 December
  });
  it("files the brown, goby and perch colours as brown, now a base colour, and gives the dodger the size its photos show", () => {
    const brown = plan.patterns.filter((p) => p.base_color === "brown").map((p) => p.canonical_name).sort();
    expect(brown).toEqual(["Bay Rat Lures Brown Trout", "Bay Rat Lures Glow Goby", "Bay Rat Lures Goby", "Cotton Cordell Special Perch", "Rapala Brown Trout", "Yakima Bait Bleeding Frog", "Yakima Bait Goby", "Yakima Bait Perch Scale", "Yakima Bait Rusty Crawdad"]);
    expect(plan.sizes.filter((x) => x.model === "Jensen Dodger").map((x) => x.size_label)).toEqual(["2/0", "3/0", "0"]);
    expect(plan.unverified.some((u) => u.includes("Jensen Dodger: the size 0 "))).toBe(false);
  });
  it("loads the body baits as plugs with their shape, the dodger as an attractor, and the six exclusives under the maker's names", () => {
    const models = new Map(plan.models.map((m) => [`${m.maker}/${m.name}`, m]));
    expect(["Bay Rat Lures/Short Shallow Diver", "Rapala/Jointed (J-11)"].map((k) => models.get(k)!.body_style)).toEqual(["stickbait", "stickbait"]);
    expect(["Yakima Bait/Mag Lip", "Cotton Cordell/Wally Diver"].map((k) => models.get(k)!.body_style)).toEqual(["crankbait", "crankbait"]);
    expect(models.get("Luhr Jensen/Jensen Dodger")).toMatchObject({ lure_type: "attractor", attractor_kind: "dodger", body_style: "dodger" });
    const exclusive = trout.filter((c) => c.edition === "exclusive");
    expect(exclusive.map((c) => c.maker_color_name).sort()).toEqual(["Gremlin", "Hell Raiser", "Ladies Man", "Pile Driver", "Small Pox", "Zombie Hunter"]);
    expect(exclusive.every((c) => c.exclusive_to === "FishUSA")).toBe(true);
    expect(plan.skus.filter((s) => s.model === "Jointed (J-11)").map((s) => s.size)).toEqual(Array(11).fill("J-11"));
  });
});
