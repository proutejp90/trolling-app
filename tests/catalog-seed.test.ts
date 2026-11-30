import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planCatalog, slug, storageAuth, storageKeyKind, storageKeyProblem } from "../src/server/jobs/catalog-seed";

const example = JSON.parse(readFileSync("seed/catalog/example.catalog.json", "utf8"));
const clone = () => JSON.parse(JSON.stringify(example));

describe("planCatalog", () => {
  const plan = planCatalog(example);
  it("reads the example file with nothing wrong, and says it is not approved", () => {
    expect(plan.problems).toEqual([]);
    expect(plan.approved).toBeNull();
    expect(plan.counts).toEqual({ makers: 1, models: 1, sizes: 2, patterns: 1, aliases: 2, colorways: 2, skus: 2, photos: 2 });
  });
  it("keeps the maker's color name exactly, and reads its finish and pattern from it", () => {
    const frog = plan.colorways.find((c) => c.maker_color_name === "Example Frog UV")!;
    expect(frog).toMatchObject({ maker: "Example Lure Co.", model: "Example Spoon", pattern: "Example Frog", finish_types: ["uv"], source_url: "https://example.com/spoons/example-frog", last_checked: "2026-11-30" });
    const glow = plan.colorways.find((c) => c.maker_color_name === "Green Glow")!;
    expect(glow).toMatchObject({ pattern: null, finish_types: ["glow"], base_color_override: "green", parse_status: "parsed" });
  });
  it("gives a part number to each size it is listed for", () => {
    expect(plan.skus).toEqual([
      { maker: "Example Lure Co.", model: "Example Spoon", colorway: "Example Frog UV", size: "Standard", maker_code: "EX-101", shop_url: null },
      { maker: "Example Lure Co.", model: "Example Spoon", colorway: "Example Frog UV", size: "Magnum", maker_code: "EX-201", shop_url: null },
    ]);
  });
  it("lists one photo a colorway and one for the model, each with where it is stored and its rights", () => {
    expect(plan.photos).toEqual([
      { maker: "Example Lure Co.", model: "Example Spoon", colorway: null, url: "https://example.com/img/spoon.jpg", larger_url: null, file: null, source_type: "maker", credit: "Example Lure Co.", rights_status: "unverified", storage_path: "catalog/example-lure-co/example-spoon/_model" },
      { maker: "Example Lure Co.", model: "Example Spoon", colorway: "Example Frog UV", url: "https://example.com/img/example-frog.jpg", larger_url: null, file: null, source_type: "maker", credit: "Example Lure Co.", rights_status: "unverified", storage_path: "catalog/example-lure-co/example-spoon/example-frog-uv" },
    ]);
    const own = clone(); own.makers[0].is_house_brand = true; own.makers[0].models[0].colorways[0].photo = { file: "photos/frog.jpg", source_type: "own" };
    expect(planCatalog(own).photos[1]).toMatchObject({ url: null, file: "photos/frog.jpg", source_type: "own", rights_status: "owned", credit: null });
  });
  it("makes storage folders from names, safely", () => {
    expect([slug("Moonshine Lures"), slug("RV 5\" Mag / UV!"), slug("  --  "), slug("Crème Brûlée")]).toEqual(["moonshine-lures", "rv-5-mag-uv", "unnamed", "creme-brulee"]);
  });

  it("says what is wrong with a file, each problem in words with where it is", () => {
    const bad = clone();
    bad.makers[0].models[0].speed_min_mph = 4; // above the max
    bad.makers[0].models[0].colorways.push({ name: "Green Glow" }); // twice
    bad.makers[0].models[0].colorways[0].part_numbers = { Jumbo: "EX-999" }; // no such size
    bad.makers[0].models[0].colorways[0].pattern = "Nobody's Pattern";
    bad.makers[0].models[0].colorways[0].photo = { url: "http://example.com/a.jpg", source_type: "maker" }; // not https
    bad.makers.push({ name: "Example Lure Co.", models: [] });
    expect(planCatalog(bad).problems).toEqual([
      "Example Lure Co. is listed twice.",
      "Example Lure Co., Example Spoon: the low speed is above the high speed.",
      "Example Lure Co., Example Spoon, Example Frog UV: there is no pattern named Nobody's Pattern in this file.",
      "Example Lure Co., Example Spoon, Example Frog UV: a part number is given for size Jumbo, which this model does not list.",
      "Example Lure Co., Example Spoon, Example Frog UV: the photo link must start with https://.",
      "Example Lure Co., Example Spoon: Green Glow is listed twice.",
    ]);
  });
  it("refuses a file that is not shaped like a catalog at all, naming the place", () => {
    expect(planCatalog({ makers: [{ name: "X", models: [{ name: "Y", lure_type: "jig", sizes: [], colorways: [] }] }] }).problems[0]).toMatch(/^makers\.0\.models\.0\.lure_type: /);
    expect(planCatalog(null).problems).toEqual(["The file is not a catalog: it needs a list of makers."]);
  });
  it("a photo needs a link or a file, never both, and only the owner's own photos come from a file", () => {
    const f = clone();
    f.makers[0].models[0].colorways[0].photo = { source_type: "maker" };
    f.makers[0].models[0].colorways[1].photo = { file: "photos/x.jpg", source_type: "retailer" };
    expect(planCatalog(f).problems).toEqual([
      "Example Lure Co., Example Spoon, Example Frog UV: the photo needs a link or a file.",
      "Example Lure Co., Example Spoon, Green Glow: only your own photos can come from a file. Give a maker's or retailer's photo as a link.",
    ]);
  });
  it("lists what the file says is unverified: a size, and whether every color comes in every size", () => {
    const f = clone();
    f.makers[0].models[0].sizes[1].verified = false;
    f.makers[0].models[0].colors_in_every_size_verified = false;
    const plan = planCatalog(f);
    expect(plan.problems).toEqual([]);
    expect(plan.unverified).toEqual([
      "Example Lure Co., Example Spoon: the size Magnum is not verified.",
      "Example Lure Co., Example Spoon: nobody has confirmed that every color comes in every one of its 2 sizes.",
    ]);
    expect(planCatalog(example).unverified).toEqual([]);
  });
  it("a larger photo link rides beside the ordinary one, never alone", () => {
    const f = clone();
    f.makers[0].models[0].colorways[0].photo.larger_url = "https://example.com/img/big/example-frog.jpg";
    expect(planCatalog(f).photos[1]).toMatchObject({ url: "https://example.com/img/example-frog.jpg", larger_url: "https://example.com/img/big/example-frog.jpg" });
    f.makers[0].models[0].colorways[0].photo = { larger_url: "https://example.com/img/big/example-frog.jpg", file: "photos/a.jpg", source_type: "own" };
    expect(planCatalog(f).problems).toEqual(["Example Lure Co., Example Spoon, Example Frog UV: a larger photo link needs the ordinary link beside it, to fall back on."]);
  });
  it("records who approved the file and when", () => {
    const ok = clone(); ok.approved = { by: "Owner", on: "2026-12-01" };
    expect(planCatalog(ok).approved).toEqual({ by: "Owner", on: "2026-12-01" });
  });
});

describe("storageAuth", () => {
  it("sends a legacy service_role key as a bearer too, and a new secret key in apikey alone", () => {
    expect(storageAuth("eyJhbGciOi.payload.sig")).toEqual({ apikey: "eyJhbGciOi.payload.sig", bearer: "eyJhbGciOi.payload.sig" });
    expect(storageAuth("sb_secret_abc")).toEqual({ apikey: "sb_secret_abc" });
  });
});

describe("storageKeyKind", () => {
  const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;
  it("tells the keys that can write from the ones that cannot, by shape", () => {
    expect([storageKeyKind("sb_secret_abc"), storageKeyKind("sb_publishable_abc"), storageKeyKind(jwt("service_role")), storageKeyKind(jwt("anon")), storageKeyKind("a-long-jwt-secret-or-password"), storageKeyKind("eyJ.notjson.x")])
      .toEqual(["secret", "publishable", "service_role", "anon", "unknown", "unknown"]);
  });
  it("says in words why a key cannot store photos, without repeating the key", () => {
    expect(storageKeyProblem("sb_secret_abc")).toBeNull();
    expect(storageKeyProblem(jwt("service_role"))).toBeNull();
    expect(storageKeyProblem("sb_publishable_abc")).toMatch(/publishable key .* can read but not write/);
    expect(storageKeyProblem(jwt("anon"))).toMatch(/anon key/);
    const odd = storageKeyProblem("hunter2hunter2hunter2")!;
    expect(odd).toMatch(/is not a Supabase API key: it is 21 characters/);
    expect(odd).not.toContain("hunter2");
  });
});
