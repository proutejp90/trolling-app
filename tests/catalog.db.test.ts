/** The lure catalog tables: who can be recommended on color, what is unique, and whose photos are whose. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("lure catalog", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID();
  let maker: string, model: string, size: string;
  const one = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
  const wipe = async () => {
    await db.query("delete from public.lure_photos where storage_path like 'test/%'");
    await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name like 'Test %')");
    await db.query("delete from public.models where maker_id in (select id from public.makers where name like 'Test %')");
    await db.query("delete from public.makers where name like 'Test %'");
    await db.query("delete from public.patterns where canonical_name like 'Test %'");
    await db.query("delete from auth.users where email like 'catalog-test-%'");
  };
  /** Runs fn as a signed-in angler or a visitor, inside a transaction that always rolls back. */
  async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
    await db.query("begin");
    try {
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? ""]);
      await db.query(`set local role ${user ? "authenticated" : "anon"}`);
      return await fn();
    } finally { await db.query("rollback"); }
  }
  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    await db.query("insert into auth.users (id, email) values ($1, 'catalog-test-a@example.com'), ($2, 'catalog-test-b@example.com')", [A, B]);
    maker = (await one("insert into public.makers (name) values ('Test Maker') returning id")).id;
    model = (await one("insert into public.models (maker_id, name, lure_type) values ($1, 'Test Spoon', 'spoon') returning id", [maker])).id;
    size = (await one("insert into public.model_sizes (model_id, size_label, length_in) values ($1, 'Magnum', 4.75) returning id", [model])).id;
  });
  const pattern = async (name: string, base: string | null = null, status = "unreviewed") => (await one("insert into public.patterns (canonical_name, base_color, review_status) values ($1, $2, $3) returning id", [name, base, status])).id as string;
  const colorway = async (name: string, patternId: string | null, extra: Record<string, unknown> = {}) => {
    const cols = Object.keys(extra);
    return (await one(`insert into public.colorways (model_id, pattern_id, maker_color_name${cols.map((c) => `, ${c}`).join("")}) values ($1, $2, $3${cols.map((_, i) => `, $${i + 4}`).join("")}) returning id`, [model, patternId, name, ...Object.values(extra)])).id as string;
  };
  const eligible = async (id: string) => one("select base_color, eligible from public.colorway_colors where colorway_id = $1", [id]);

  it("a colorway with no known base color is listed but not eligible to be recommended on color", async () => {
    const id = await colorway("Mongolian Beef", await pattern("Test Mongolian Beef"));
    expect(await eligible(id)).toEqual({ base_color: null, eligible: false });
    // A pattern with a color nobody has reviewed is not trusted either.
    const guessed = await colorway("Glow Bloody Nose", await pattern("Test Bloody Nose", "red", "unreviewed"));
    expect(await eligible(guessed)).toEqual({ base_color: null, eligible: false });
  });

  it("reviewing a pattern's base color makes every maker's version of it eligible at once, except where a maker's own differs", async () => {
    const p = await pattern("Test NBK");
    const other = (await one("insert into public.models (maker_id, name, lure_type) values ($1, 'Test Plug', 'plug') returning id", [maker])).id;
    const a = await colorway("NBK", p), b = await colorway("Exclusive Color - NBK-Orange Back", p, { back: "orange" });
    const c = (await one("insert into public.colorways (model_id, pattern_id, maker_color_name, base_color_override) values ($1, $2, 'NBK', 'green') returning id", [other, p])).id;
    expect((await eligible(a)).eligible).toBe(false);
    expect(await eligible(c)).toEqual({ base_color: "green", eligible: true }); // the maker's own version was already known
    await db.query("update public.patterns set base_color = 'black', review_status = 'reviewed' where id = $1", [p]);
    expect(await eligible(a)).toEqual({ base_color: "black", eligible: true });
    expect(await eligible(b)).toEqual({ base_color: "black", eligible: true });
    expect(await eligible(c)).toEqual({ base_color: "green", eligible: true });
    // A disputed pattern is pulled back out.
    await db.query("update public.patterns set review_status = 'disputed' where id = $1", [p]);
    expect((await eligible(a)).eligible).toBe(false);
  });

  it("a discontinued colorway keeps its full name and is no longer recommended", async () => {
    const id = await colorway("Super Glow Hot Dolphin-Blue", null, { base_color_override: "blue", discontinued: true });
    expect(await one("select maker_color_name from public.colorways where id = $1", [id])).toEqual({ maker_color_name: "Super Glow Hot Dolphin-Blue" });
    expect((await eligible(id)).eligible).toBe(false);
  });

  it("names are unique where the spec says so, and only the engine's finish words are stored", async () => {
    await expect(db.query("insert into public.makers (name) values ('Test Maker')")).rejects.toThrow(/unique/);
    await expect(db.query("insert into public.models (maker_id, name, lure_type) values ($1, 'Test Spoon', 'spoon')", [maker])).rejects.toThrow(/unique/);
    await expect(db.query("insert into public.model_sizes (model_id, size_label) values ($1, 'Magnum')", [model])).rejects.toThrow(/unique/);
    await pattern("Test Wonderbread");
    await expect(pattern("Test Wonderbread")).rejects.toThrow(/unique/);
    await colorway("UV Dolphin", null, { finish_types: ["uv", "pearl", "holographic", "hammered"] });
    await expect(colorway("Sparkle", null, { finish_types: ["sparkle"] })).rejects.toThrow(/check/);
    await expect(db.query("insert into public.models (maker_id, name, lure_type, attractor_kind) values ($1, 'Test Odd', 'spoon', 'flasher')", [maker])).rejects.toThrow(/check/);
    const c = await colorway("Chrome/Pearl", null);
    await db.query("insert into public.skus (colorway_id, model_size_id, maker_code) values ($1, $2, 'S-NBK')", [c, size]);
    await expect(db.query("insert into public.skus (colorway_id, model_size_id) values ($1, $2)", [c, size])).rejects.toThrow(/unique/);
  });

  it("the catalog is public to read and closed to write", async () => {
    await colorway("Glow Green Lightning", null);
    expect(await as(null, async () => (await db.query("select count(*)::int as n from public.colorways where model_id = $1", [model])).rows[0].n)).toBe(1);
    await expect(as(A, () => db.query("insert into public.makers (name) values ('Test Mine')"))).rejects.toThrow(/row-level security/);
    await expect(as(null, () => db.query("update public.patterns set base_color = 'red'"))).resolves.toMatchObject({ rowCount: 0 });
  });

  it("a lure an angler submits is theirs alone until the owner approves it", async () => {
    await as(A, async () => {
      await db.query("insert into public.colorways (model_id, maker_color_name, submitted_by, approved) values ($1, 'My Custom', $2, false)", [model, A]);
      expect((await db.query("select 1 from public.colorways where maker_color_name = 'My Custom'")).rowCount).toBe(1);
      // An angler cannot slip one straight into the catalog.
      await expect(db.query("insert into public.colorways (model_id, maker_color_name, submitted_by, approved) values ($1, 'Sneaky', $2, true)", [model, A])).rejects.toThrow(/row-level security/);
    });
    const mine = await colorway("My Custom", null, { submitted_by: A, approved: false });
    expect(await as(B, async () => (await db.query("select 1 from public.colorways where id = $1", [mine])).rowCount)).toBe(0);
    expect(await as(null, async () => (await db.query("select 1 from public.colorways where id = $1", [mine])).rowCount)).toBe(0);
    expect((await eligible(mine)).eligible).toBe(false);
  });

  it("a private angler photo is not readable by another angler; catalog photos are public unless hidden", async () => {
    const c = await colorway("Glow Blue Spatter Back", null);
    await db.query(
      `insert into public.lure_photos (colorway_id, storage_path, source_type, rights_status, uploaded_by, hidden) values
       ($1, 'test/maker.webp', 'maker', 'unverified', null, false), ($1, 'test/hidden.webp', 'retailer', 'unverified', null, true), ($1, 'test/angler.webp', 'angler', 'owned', $2, false)`, [c, A]);
    const seen = (user: string | null) => as(user, async () => (await db.query("select storage_path from public.lure_photos where storage_path like 'test/%' order by 1")).rows.map((r) => r.storage_path));
    expect(await seen(A)).toEqual(["test/angler.webp", "test/maker.webp"]);
    expect(await seen(B)).toEqual(["test/maker.webp"]);
    expect(await seen(null)).toEqual(["test/maker.webp"]);
    // An angler can add a photo only as their own.
    await expect(as(B, () => db.query("insert into public.lure_photos (colorway_id, storage_path, source_type, rights_status, uploaded_by) values ($1, 'test/b.webp', 'maker', 'owned', $2)", [c, B]))).rejects.toThrow(/row-level security/);
    await expect(as(B, () => db.query("insert into public.lure_photos (colorway_id, storage_path, source_type, rights_status, uploaded_by) values ($1, 'test/b.webp', 'angler', 'owned', $2)", [c, B]))).resolves.toBeTruthy();
    // The same source is stored once, so running the seed twice adds nothing.
    await db.query("insert into public.lure_photos (colorway_id, storage_path, source_type, source_url) values ($1, 'test/one.webp', 'maker', 'https://example.com/a.jpg')", [c]);
    await expect(db.query("insert into public.lure_photos (colorway_id, storage_path, source_type, source_url) values ($1, 'test/two.webp', 'maker', 'https://example.com/a.jpg')", [c])).rejects.toThrow(/unique/);
  });
});
