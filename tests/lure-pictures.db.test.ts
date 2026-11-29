/** What picture a lure gets: the colorway's photo, else the model's, else a drawn swatch. And when a photo may not be shown. */
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { lurePhotos } from "../src/server/lure-photos";
import { recommend } from "../src/server/recommend";
import { swatchLabel, swatchParts } from "../src/lib/swatch";

const url = process.env.DATABASE_URL;

describe("drawn swatch", () => {
  it("is drawn from base color, secondary color, finish and marking, and says in words what it shows", () => {
    const look = { base_color: "silver", secondary_color: "green", marking: "none", finish_types: ["chrome"] };
    expect(swatchParts(look)).toMatchObject({ body: expect.any(String), back: expect.any(String), marking: null, ring: null });
    expect(swatchLabel(look)).toBe("Drawn swatch: silver with a green back, chrome");
    const ladder = { base_color: "green", secondary_color: null, marking: "ladder", finish_types: ["glow"] };
    expect(swatchParts(ladder)).toMatchObject({ back: null, marking: "ladder", ring: "glow" });
    expect(swatchLabel(ladder)).toBe("Drawn swatch: green, glow, ladder marking");
    // Every base color the rules know has a color to draw with, and no two look the same.
    const colors = ["red", "orange", "yellow", "chartreuse", "green", "blue", "purple", "pink", "white", "black", "silver", "gold", "copper"];
    expect(new Set(colors.map((c) => swatchParts({ base_color: c, secondary_color: null, marking: "none", finish_types: [] }).body)).size).toBe(colors.length);
  });
  it("a lure whose color nobody has confirmed still shows something, and says the color is not known", () => {
    const unknown = { base_color: null, secondary_color: null, marking: null, finish_types: [] };
    expect(swatchParts(unknown).body).toEqual(expect.any(String));
    expect(swatchLabel(unknown)).toBe("Drawn swatch: color not known");
  });
});

describe.skipIf(!url)("lure photos", () => {
  let db: pg.Client, model: string, maker: string, plain: string, other: string;
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.query("delete from public.lure_photos where storage_path like 'test/%'"); await db.query("update public.makers set photos_allowed = true"); await db.end(); });
  beforeEach(async () => {
    await db.query("delete from public.lure_photos where storage_path like 'test/%'");
    await db.query("update public.makers set photos_allowed = true");
    const rows = (await db.query("select c.id, c.model_id, m.maker_id from public.colorways c join public.models m on m.id = c.model_id where m.name = 'Magnum spoon' order by c.maker_color_name limit 2")).rows;
    plain = rows[0].id; other = rows[1].id; model = rows[0].model_id; maker = rows[0].maker_id;
  });
  const add = (path: string, over: Record<string, unknown> = {}) => {
    const row = { colorway_id: null, model_id: null, source_type: "maker", rights_status: "unverified", is_primary: false, hidden: false, credit: null, ...over };
    return db.query("insert into public.lure_photos (storage_path, colorway_id, model_id, source_type, rights_status, is_primary, hidden, credit) values ($1, $2, $3, $4, $5, $6, $7, $8)",
      [`test/${path}`, row.colorway_id, row.model_id, row.source_type, row.rights_status, row.is_primary, row.hidden, row.credit]);
  };
  const photos = (show = true) => lurePhotos(db, [plain, other], show);

  it("a colorway with no photo shows its model's photo; with neither, it shows a swatch", async () => {
    expect((await photos()).size).toBe(0);                       // neither: the screen draws a swatch
    await add("model", { model_id: model });
    expect((await photos()).get(plain)!.thumb).toMatch(/\/lure-photos\/test\/model\/96\.webp$/);
    expect((await photos()).get(other)!.thumb).toMatch(/test\/model\/96\.webp$/);
    await add("second", { colorway_id: plain });
    await add("primary", { colorway_id: plain, is_primary: true });
    const p = (await photos()).get(plain)!;
    expect(p).toMatchObject({ thumb: expect.stringMatching(/test\/primary\/96\.webp$/), card: expect.stringMatching(/test\/primary\/320\.webp$/), full: expect.stringMatching(/test\/primary\/1024\.webp$/) });
    expect((await photos()).get(other)!.thumb).toMatch(/test\/model\/96\.webp$/); // the other colorway still has only its model's
  });

  it("a photo that is not the owner's own carries a credit line; the owner's own carries none", async () => {
    await add("theirs", { colorway_id: plain });
    await add("ours", { colorway_id: other, source_type: "own", rights_status: "owned" });
    const got = await photos();
    expect(got.get(plain)!.credit).toBe("Photo: Generic");
    expect(got.get(other)!.credit).toBeNull();
    await db.query("update public.lure_photos set credit = 'Tackle Shop' where storage_path = 'test/theirs'");
    expect((await photos()).get(plain)!.credit).toBe("Photo: Tackle Shop");
  });

  it("setting photos_allowed to false for a maker removes its photos in the same request", async () => {
    await add("a", { colorway_id: plain }); await add("m", { model_id: model });
    expect((await photos()).size).toBe(2);
    await db.query("update public.makers set photos_allowed = false where id = $1", [maker]);
    expect((await photos()).size).toBe(0);
  });

  it("with show_unverified_photos off, only owned and permission-granted photos display", async () => {
    await add("unverified", { colorway_id: plain, is_primary: true });
    await add("asked", { colorway_id: other, rights_status: "permission_requested" });
    expect((await photos(false)).size).toBe(0);
    await add("granted", { colorway_id: plain, rights_status: "permission_granted" });
    await add("owned", { model_id: model, source_type: "own", rights_status: "owned" });
    const got = await photos(false);
    expect(got.get(plain)!.thumb).toMatch(/test\/granted\//);   // the unverified primary is passed over
    expect(got.get(other)!.thumb).toMatch(/test\/owned\//);     // falls back to the model's owned photo
  });

  it("a hidden photo, and an angler's private photo, never show in the catalog", async () => {
    await add("hidden", { colorway_id: plain, hidden: true });
    await add("angler", { colorway_id: plain, source_type: "angler", rights_status: "owned" });
    expect((await photos()).size).toBe(0);
  });

  it("every setup in a recommendation carries what is needed to draw it, photo or not", async () => {
    const r = await recommend({ port: "Muskegon", date: "2026-08-10", time_of_day: "day", answers: { clarity: "clear", sky: "bright", wind: "breezy", mode: "offshore" } }, { db, now: new Date("2026-08-10T15:00:00Z"), store: false });
    for (const s of r.engine.setups) {
      const t = r.traits[s.finish_id]!;
      expect(t.look.base_color, s.finish_name).toEqual(expect.any(String));
      expect(t.look.finish_types.length).toBeGreaterThan(0);
      expect(t.photo).toBeNull();
      if (s.attractor_finish_id) expect(r.traits[s.attractor_finish_id]!.look.base_color).toEqual(expect.any(String));
    }
    const first = r.engine.setups[0]!;
    await add("card", { colorway_id: first.finish_id });
    const again = await recommend({ port: "Muskegon", date: "2026-08-10", time_of_day: "day", answers: { clarity: "clear", sky: "bright", wind: "breezy", mode: "offshore" } }, { db, now: new Date("2026-08-10T15:00:00Z"), store: false });
    expect(again.traits[first.finish_id]!.photo).toMatchObject({ thumb: expect.stringMatching(/test\/card\/96\.webp$/), credit: "Photo: Generic" });
  });
});
