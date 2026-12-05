/** The flashers, flies and meat rigs added from the owner's CSV files of 2 December 2026 (seed/catalog/flies/README.md). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mergeCatalogCsv } from "../src/server/jobs/catalog-csv";
import { planCatalog } from "../src/server/jobs/catalog-seed";

const catalog = JSON.parse(readFileSync("seed/catalog/catalog.json", "utf8"));
const read = (f: string) => readFileSync(`seed/catalog/flies/${f}`, "utf8");
const HEAD = "maker,model,maker_color_name,shared_pattern,color_words_in_name,base_color_OWNER_TO_FILL,photo_url,photo_source_type,photo_rights_status,source_url,retailer_item_or_maker_code,review_status\n";

describe("reading flashers, flies and meat rigs", () => {
  const models = "maker,model,lure_type,body_style,size_label,length_in,weight_oz,notes,source_url\n"
    + "Pro-Troll,ProChip Fin Flasher,attractor,flasher,PC8,8,,,https://www.fishusa.com/p\n"
    + "Howie Tackle,Howie Fly,fly,,,,,,https://www.fishusa.com/h\n";
  const colors = HEAD
    + "Pro-Troll,ProChip Fin Flasher,Green Glow,,green,,https://cdn11.bigcommerce.com/s-x/images/stencil/400w/attribute_rule_images/1_source_2.jpg,retailer,unverified,https://www.fishusa.com/p,,needs_review\n"
    + "Howie Tackle,Howie Fly,Blue Bubble,,blue,,,,,https://www.fishusa.com/h,,needs_review\n";
  const out = mergeCatalogCsv({ approved: null, patterns: [], makers: [] }, models, colors, "2026-12-05");

  it("files a flasher as a flasher, and a fly with no size listed with no size", () => {
    expect(out.problems).toEqual([]);
    const [flasher, fly] = out.file.makers.map((m) => m.models[0]!);
    expect(flasher).toMatchObject({ lure_type: "attractor", attractor_kind: "flasher", sizes: [{ label: "PC8", length_in: 8, verified: false }] });
    expect(fly).toMatchObject({ lure_type: "fly", sizes: [] });
    expect(out.counts).toEqual({ makers: 2, models: 2, sizes: 1, colorways: 2, photos: 1 });
  });

  it("keeps the shop's small swatch and adds the same picture at full size from the same address", () => {
    expect(out.file.makers[0]!.models[0]!.colorways![0]!.photo).toEqual({
      url: "https://cdn11.bigcommerce.com/s-x/images/stencil/400w/attribute_rule_images/1_source_2.jpg",
      larger_url: "https://cdn11.bigcommerce.com/s-x/images/stencil/1280w/attribute_rule_images/1_source_2.jpg",
      source_type: "retailer", credit: "FishUSA",
    });
  });
});

describe("the catalog file with the flashers, flies and meat rigs", () => {
  const plan = planCatalog(catalog);
  const count = (maker: string, model: string) => plan.colorways.filter((c) => c.maker === maker && c.model === model).length;

  it("is what the files give: running the import again changes nothing", () => {
    const again = mergeCatalogCsv(catalog, read("flies_models_sizes.csv"), read("flies_colorways.csv"), "2026-12-05");
    expect(again.problems).toEqual([]);
    expect(again.counts).toEqual({ makers: 0, models: 0, sizes: 0, colorways: 0, photos: 0 });
  });

  it("holds every colour the owner's file lists, under the maker's own name", () => {
    expect(plan.problems).toEqual([]);
    expect([count("Dreamweaver", "Spin Doctor"), count("Pro-Troll", "ProChip Fin Flasher"), count("A-TOM-MIK", "Tournament Series Trolling Fly"), count("A-TOM-MIK", "King Meat Rig"), count("Howie Tackle", "Howie Fly"),
      count("Dreamweaver", "Cut Bait Meat Head Rig"), count("Dreamweaver", "Action Trolling Fly"), count("A-TOM-MIK", "Terminator Meat Rig"), count("A-TOM-MIK", "Live Tournament Series Trolling Fly")])
      .toEqual([124, 77, 53, 34, 26, 18, 17, 12, 11]);
  });

  it("files the new models by type, the ProChip as a flasher in three sizes not matched to colours", () => {
    const m = (maker: string, model: string) => plan.models.find((x) => x.maker === maker && x.name === model)!;
    expect(m("Pro-Troll", "ProChip Fin Flasher")).toMatchObject({ lure_type: "attractor", attractor_kind: "flasher" });
    expect(plan.sizes.filter((s) => s.model === "ProChip Fin Flasher").map((s) => s.size_label)).toEqual(["PC4", "PC8", "PC11"]);
    expect(plan.unverified.some((u) => u.includes("ProChip Fin Flasher"))).toBe(true);
    for (const fly of ["Howie Fly", "Tournament Series Trolling Fly", "Live Tournament Series Trolling Fly", "Action Trolling Fly"]) expect(plan.models.find((x) => x.name === fly)!.lure_type).toBe("fly");
    for (const rig of ["King Meat Rig", "Terminator Meat Rig", "Cut Bait Meat Head Rig"]) expect(plan.models.find((x) => x.name === rig)!.lure_type).toBe("meat_rig");
  });

  it("has a photo link for each of the 340 new colours that had one, credited to the shop and marked unverified", () => {
    const NEW = new Set(["Pro-Troll", "Howie Tackle", "A-TOM-MIK"]);
    const fresh = plan.photos.filter((p) => NEW.has(p.maker) || ["Action Trolling Fly", "Cut Bait Meat Head Rig"].includes(p.model));
    expect(fresh.length + 101).toBe(340);
    expect(fresh.every((p) => p.source_type === "retailer" && p.larger_url?.includes("/stencil/1280w/"))).toBe(true);
  });
});
