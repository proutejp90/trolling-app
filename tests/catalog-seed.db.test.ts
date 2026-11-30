/** The catalog seed job against the database: what it writes, and that running it twice writes nothing more. */
import { readFileSync } from "node:fs";
import pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fetchBytes } from "../src/server/fetcher";
import { applyCatalog, planCatalog, seedPhotos, sizePhoto, MAX_PHOTO_BYTES, PhotoStoreError, type PhotoDeps } from "../src/server/jobs/catalog-seed";
import { lurePhotos } from "../src/server/lure-photos";

const url = process.env.DATABASE_URL;
const example = () => JSON.parse(readFileSync("seed/catalog/example.catalog.json", "utf8"));
const approved = () => ({ ...example(), approved: { by: "Owner", on: "2026-12-01" } });

describe("sizePhoto", () => {
  it("makes three WebP sizes by the long edge and keeps the original's shape", async () => {
    const wide = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: { r: 10, g: 120, b: 60 } } }).jpeg().toBuffer();
    const sized = await sizePhoto(wide);
    expect([sized.width, sized.height]).toEqual([2000, 1000]);
    const meta = await Promise.all(sized.files.map((f) => sharp(f.bytes).metadata()));
    expect(meta.map((m) => [m.format, m.width, m.height])).toEqual([["webp", 96, 48], ["webp", 320, 160], ["webp", 1024, 512]]);
  });
  it("never blows a small picture up, and still gives all three files", async () => {
    const small = await sharp({ create: { width: 200, height: 300, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toBuffer();
    const meta = await Promise.all((await sizePhoto(small)).files.map((f) => sharp(f.bytes).metadata()));
    expect(meta.map((m) => [m.width, m.height])).toEqual([[64, 96], [200, 300], [200, 300]]);
  });
  it("refuses what is not a picture, and a file that is too large", async () => {
    await expect(sizePhoto(Buffer.from("<html>Not found</html>"))).rejects.toThrow("not a picture");
    await expect(sizePhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))).rejects.toThrow("not a JPEG");
    await expect(sizePhoto(new Uint8Array(MAX_PHOTO_BYTES + 1))).rejects.toThrow("larger than 20 MB");
  });
});

describe.skipIf(!url)("catalog seed job", () => {
  let db: pg.Client;
  const stored = new Map<string, number>();
  const asked: string[] = [];
  const fixturesBefore = process.env.FIXTURES;
  const deps: PhotoDeps = {
    store: { put: async (path, bytes) => void stored.set(path, bytes.byteLength) },
    download: async (link, key) => { asked.push(link); return (await fetchBytes(link, { key, maxBytes: MAX_PHOTO_BYTES })).bytes; },
    readFile: async () => { throw new Error("no file"); },
  };
  const count = async (table: string) => Number((await db.query(`select count(*) from public.${table}`)).rows[0].count);
  const tables = ["makers", "models", "model_sizes", "pattern_families", "patterns", "pattern_aliases", "colorways", "skus", "lure_photos"];
  const counts = async () => { const out: Record<string, number> = {}; for (const t of tables) out[t] = await count(t); return out; };
  const clean = async () => {
    await db.query("delete from public.lure_photos where storage_path like 'catalog/example-lure-co/%'");
    await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = 'Example Lure Co.')");
    await db.query("delete from public.models where maker_id in (select id from public.makers where name = 'Example Lure Co.')");
    await db.query("delete from public.makers where name = 'Example Lure Co.'");
    await db.query("delete from public.patterns where canonical_name in ('Example Frog', 'Example Lure Co. Mystery')");
    await db.query("delete from public.pattern_families where name = 'frog' and not exists (select 1 from public.patterns p where p.family_id = pattern_families.id)");
  };
  beforeAll(async () => { process.env.FIXTURES = "replay:catalog"; db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { process.env.FIXTURES = fixturesBefore; await clean(); await db.end(); });
  beforeEach(async () => { await clean(); stored.clear(); asked.length = 0; });

  it("writes nothing from a file that is not approved, or one with a problem", async () => {
    const before = await counts();
    await expect(applyCatalog(db, planCatalog(example()))).rejects.toThrow("not approved");
    await expect(seedPhotos(db, planCatalog(example()), deps)).rejects.toThrow("No photo was fetched");
    const bad = approved(); bad.makers[0].models[0].colorways.push({ name: "Green Glow" });
    await expect(applyCatalog(db, planCatalog(bad))).rejects.toThrow("1 problem");
    expect(await counts()).toEqual(before);
    expect(asked).toEqual([]);
  });

  it("loads makers, models, sizes, patterns, colors and part numbers, with the maker's color name untouched", async () => {
    const { added } = await applyCatalog(db, planCatalog(approved()));
    expect(added).toMatchObject({ makers: 1, models: 1, sizes: 2, patterns: 1, aliases: 2, colorways: 2, skus: 2 });
    const { rows } = await db.query(
      `select c.maker_color_name, p.canonical_name as pattern, c.finish_types, c.source_url, c.last_checked::text, c.approved,
              (select array_agg(s.maker_code order by s.maker_code) from public.skus s where s.colorway_id = c.id) as codes
       from public.colorways c join public.models m on m.id = c.model_id join public.makers k on k.id = m.maker_id
       left join public.patterns p on p.id = c.pattern_id where k.name = 'Example Lure Co.' order by 1`);
    expect(rows).toEqual([
      { maker_color_name: "Example Frog UV", pattern: "Example Frog", finish_types: ["uv"], source_url: "https://example.com/spoons/example-frog", last_checked: "2026-11-30", approved: true, codes: ["EX-101", "EX-201"] },
      { maker_color_name: "Green Glow", pattern: null, finish_types: ["glow"], source_url: "https://example.com/spoons/green-glow", last_checked: "2026-11-30", approved: true, codes: null },
    ]);
  });

  it("run a second time it adds nothing, and leaves the owner's corrections alone", async () => {
    await applyCatalog(db, planCatalog(approved()));
    await seedPhotos(db, planCatalog(approved()), deps);
    await db.query("update public.colorways set base_color_override = 'chartreuse', parse_status = 'parsed' where maker_color_name = 'Example Frog UV'");
    const before = await counts();
    asked.length = 0;
    const again = approved(); again.makers[0].models[0].colorways[1].discontinued = true; again.makers[0].models[0].colorways[1].checked_on = "2027-03-01";
    const { added } = await applyCatalog(db, planCatalog(again));
    const photos = await seedPhotos(db, planCatalog(again), deps);
    expect(Object.values(added).every((n) => n === 0)).toBe(true);
    expect(photos).toEqual({ stored: 0, larger: 0, already: 2, not_tried: 0, failed: [] });
    expect(asked).toEqual([]); // no photo is fetched twice
    expect(await counts()).toEqual(before);
    const { rows } = await db.query("select maker_color_name, base_color_override, discontinued, last_checked::text from public.colorways where maker_color_name in ('Example Frog UV', 'Green Glow') and source_url like 'https://example.com/%' order by 1");
    expect(rows).toEqual([
      { maker_color_name: "Example Frog UV", base_color_override: "chartreuse", discontinued: false, last_checked: "2026-11-30" },
      { maker_color_name: "Green Glow", base_color_override: "green", discontinued: true, last_checked: "2027-03-01" },
    ]);
  });

  it("fetches each listed photo once, stores three sizes, and the app then shows it", async () => {
    await applyCatalog(db, planCatalog(approved()));
    expect(await seedPhotos(db, planCatalog(approved()), deps)).toEqual({ stored: 2, larger: 0, already: 0, not_tried: 0, failed: [] });
    expect(asked).toEqual(["https://example.com/img/spoon.jpg", "https://example.com/img/example-frog.jpg"]);
    expect([...stored.keys()].sort()).toEqual([
      "catalog/example-lure-co/example-spoon/_model/1024.webp", "catalog/example-lure-co/example-spoon/_model/320.webp", "catalog/example-lure-co/example-spoon/_model/96.webp",
      "catalog/example-lure-co/example-spoon/example-frog-uv/1024.webp", "catalog/example-lure-co/example-spoon/example-frog-uv/320.webp", "catalog/example-lure-co/example-spoon/example-frog-uv/96.webp",
    ]);
    const { rows } = await db.query("select storage_path, source_type, source_url, credit, rights_status, is_primary, width, height, colorway_id is not null as of_color from public.lure_photos where storage_path like 'catalog/example-lure-co/%' order by colorway_id is not null, storage_path");
    expect(rows).toEqual([
      { storage_path: "catalog/example-lure-co/example-spoon/_model", source_type: "maker", source_url: "https://example.com/img/spoon.jpg", credit: "Example Lure Co.", rights_status: "unverified", is_primary: false, width: 300, height: 200, of_color: false },
      { storage_path: "catalog/example-lure-co/example-spoon/example-frog-uv", source_type: "maker", source_url: "https://example.com/img/example-frog.jpg", credit: "Example Lure Co.", rights_status: "unverified", is_primary: true, width: 1600, height: 900, of_color: true },
    ]);
    // The frog shows its own photo; the color with none shows the model's.
    const ids = (await db.query("select c.id, c.maker_color_name from public.colorways c where c.source_url like 'https://example.com/spoons/%' order by 2")).rows;
    const shown = await lurePhotos(db, ids.map((r) => r.id), true);
    expect(shown.get(ids[0].id)!.card).toMatch(/\/lure-photos\/catalog\/example-lure-co\/example-spoon\/example-frog-uv\/320\.webp$/);
    expect(shown.get(ids[1].id)!.card).toMatch(/\/example-spoon\/_model\/320\.webp$/);
    // With unverified photos turned off, neither shows: no permission is on file.
    expect((await lurePhotos(db, ids.map((r) => r.id), false)).size).toBe(0);
  });

  it("a maker with permission on file has its photos marked so, and they show with unverified photos off", async () => {
    const f = approved(); f.makers[0].photo_permission = { granted_by: "A. Person, Example Lure Co.", granted_on: "2026-12-02" };
    await applyCatalog(db, planCatalog(f));
    await seedPhotos(db, planCatalog(f), deps);
    const ids = (await db.query("select c.id from public.colorways c where c.source_url like 'https://example.com/spoons/%'")).rows.map((r) => r.id);
    expect((await lurePhotos(db, ids, false)).size).toBe(2);
  });

  it("tries a larger copy first and keeps it only if it loads; otherwise the link as given is used", async () => {
    const f = approved();
    // The model's larger link gives a real picture (the frog's 1600px fixture); the frog's larger link gives a web page.
    f.makers[0].models[0].photo.larger_url = "https://example.com/img/big/spoon.jpg";
    f.makers[0].models[0].colorways[0].photo.larger_url = "https://example.com/img/big/missing.jpg";
    await applyCatalog(db, planCatalog(f));
    const keys: Record<string, string> = {
      "https://example.com/img/big/spoon.jpg": "catalog/example-lure-co/example-spoon/example-frog-uv",
      "https://example.com/img/big/missing.jpg": "catalog/example-lure-co/example-spoon/not-a-picture",
    };
    const out = await seedPhotos(db, planCatalog(f), { ...deps, download: async (link, key) => { asked.push(link); return (await fetchBytes(link, { key: keys[link] ?? key, maxBytes: MAX_PHOTO_BYTES })).bytes; } });
    expect(out).toEqual({ stored: 2, larger: 1, already: 0, not_tried: 0, failed: [] });
    expect(asked).toEqual(["https://example.com/img/big/spoon.jpg", "https://example.com/img/big/missing.jpg", "https://example.com/img/example-frog.jpg"]);
    const { rows } = await db.query("select source_url, width from public.lure_photos where storage_path like 'catalog/example-lure-co/%' order by colorway_id is not null");
    // The link on record is always the one in the file, so a re-run still knows the photo.
    expect(rows).toEqual([{ source_url: "https://example.com/img/spoon.jpg", width: 1600 }, { source_url: "https://example.com/img/example-frog.jpg", width: 1600 }]);
  });

  it("when storage refuses, the job stops at once, says why, and keeps no row; a later run stores everything", async () => {
    await applyCatalog(db, planCatalog(approved()));
    const refused: PhotoDeps = { ...deps, store: { put: async () => { throw new PhotoStoreError("storage answered 400: Invalid key"); } } };
    expect(await seedPhotos(db, planCatalog(approved()), refused)).toEqual({ stored: 0, larger: 0, already: 0, not_tried: 1, failed: [{ photo: "Example Lure Co., Example Spoon", why: "storage answered 400: Invalid key" }] });
    expect(asked).toEqual(["https://example.com/img/spoon.jpg"]); // the second photo's site is not asked
    expect(await count("lure_photos where storage_path like 'catalog/example-lure-co/%'")).toBe(0);
    expect(await seedPhotos(db, planCatalog(approved()), deps)).toMatchObject({ stored: 2, not_tried: 0, failed: [] });
  });

  it("a link that does not give a picture is reported and nothing is kept for it; the rest still load", async () => {
    const f = approved(); f.makers[0].models[0].colorways[1].photo = { url: "https://example.com/img/x.jpg", source_type: "maker" };
    await applyCatalog(db, planCatalog(f));
    const broken: PhotoDeps = { ...deps, download: async (link, key) => (await fetchBytes(link, { key: link.endsWith("x.jpg") ? "catalog/example-lure-co/example-spoon/not-a-picture" : key, maxBytes: MAX_PHOTO_BYTES })).bytes };
    const out = await seedPhotos(db, planCatalog(f), broken);
    expect(out).toEqual({ stored: 2, larger: 0, already: 0, not_tried: 0, failed: [{ photo: "Example Lure Co., Example Spoon, Green Glow", why: "it is not a picture this job can read" }] });
    expect([...stored.keys()].some((k) => k.includes("green-glow"))).toBe(false);
    expect(await count("lure_photos where storage_path like 'catalog/example-lure-co/example-spoon/green-glow%'")).toBe(0);
  });
  describe("base colors", () => {
    /** The example file with a second model sharing the frog pattern, and a color with a pattern of its own. */
    const withColors = (frog: { base_color: string; review?: string }, mysteryPattern = true) => {
      const f = approved();
      f.patterns[0] = { ...f.patterns[0], ...frog };
      f.patterns.push({ name: "Example Lure Co. Mystery", base_color: "gold" });
      f.makers[0].models.push({ name: "Example Plug", lure_type: "plug", sizes: [{ label: "One" }], colorways: [{ name: "Frog Plug", pattern: "Example Frog" }] });
      f.makers[0].models[0].colorways.push(mysteryPattern ? { name: "Mystery", pattern: "Example Lure Co. Mystery" } : { name: "Mystery" });
      return f;
    };
    const colors = async () => (await db.query(
      `select v.maker_color_name as color, v.base_color, v.eligible, p.review_status, p.base_color as proposed
       from public.colorway_colors v join public.colorways c on c.id = v.colorway_id join public.models m on m.id = c.model_id
       join public.makers k on k.id = m.maker_id left join public.patterns p on p.id = c.pattern_id
       where k.name = 'Example Lure Co.' and v.maker_color_name in ('Example Frog UV', 'Frog Plug', 'Mystery') order by 1`)).rows;

    it("loads a proposed base color but does not recommend on it until the owner approves", async () => {
      await applyCatalog(db, planCatalog(withColors({ base_color: "green" })));
      expect(await colors()).toEqual([
        { color: "Example Frog UV", base_color: null, eligible: false, review_status: "unreviewed", proposed: "green" },
        { color: "Frog Plug", base_color: null, eligible: false, review_status: "unreviewed", proposed: "green" },
        { color: "Mystery", base_color: null, eligible: false, review_status: "unreviewed", proposed: "gold" },
      ]);
      const { added, changed } = await applyCatalog(db, planCatalog(withColors({ base_color: "green", review: "approved" })));
      expect(added.patterns).toBe(0);
      expect(changed).toEqual({ patterns: 1, colorways: 0 });
      expect((await colors()).filter((c) => c.color !== "Mystery").map((c) => [c.color, c.base_color, c.eligible])).toEqual([["Example Frog UV", "green", true], ["Frog Plug", "green", true]]);
    });

    it("a changed base color changes every version of the pattern at once", async () => {
      await applyCatalog(db, planCatalog(withColors({ base_color: "green", review: "approved" })));
      await applyCatalog(db, planCatalog(withColors({ base_color: "chartreuse", review: "approved" })));
      expect((await colors()).filter((c) => c.color !== "Mystery").map((c) => c.base_color)).toEqual(["chartreuse", "chartreuse"]);
      const again = await applyCatalog(db, planCatalog(withColors({ base_color: "chartreuse", review: "approved" })));
      expect(again.changed).toEqual({ patterns: 0, colorways: 0 });
    });

    it("a color already in that the file gives a pattern moves to it", async () => {
      await applyCatalog(db, planCatalog(withColors({ base_color: "green" }, false)));
      expect((await colors()).find((c) => c.color === "Mystery")!.proposed).toBeNull();
      const { changed } = await applyCatalog(db, planCatalog(withColors({ base_color: "green" })));
      expect(changed.colorways).toBe(1);
      expect((await colors()).find((c) => c.color === "Mystery")!.proposed).toBe("gold");
    });
  });
});
