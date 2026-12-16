/** The owner's review queue and stores (docs/PRICES.md, B3 and B4) against the database. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { shippingWords, syncLate, syncedWords } from "../src/lib/price-stores";
import { act, queue, saveStore, searchCatalog, stores } from "../src/server/prices/admin";
import { matchListings } from "../src/server/prices/match-run";
import { clearPriceFixture, DOMAIN, MAKER, priceFixture, type PriceFixture } from "./price-fixture";

const url = process.env.DATABASE_URL;
const NOW = new Date("2026-12-16T15:00:00Z");

describe.skipIf(!url)("the price review queue", () => {
  let db: pg.Client, f: PriceFixture;
  const admin = randomUUID(), other = randomUUID();
  const propose = async (id: string, color: string, size: string, confidence: number) =>
    db.query("update public.price_listings set match_status = 'proposed', colorway_id = $2, model_size_id = $3, match_confidence = $4, match_tried_version = 'price-match-v1' where id = $1", [id, f.color[color], f.size[size], confidence]);
  const aliases = async (color: string) => (await db.query("select store_aliases from public.colorways where id = $1", [f.color[color]])).rows[0].store_aliases as string[];
  const mine = async (tab: Parameters<typeof queue>[1]) => { const q = await queue(db, tab, admin, NOW); return { ...q, items: q.items.filter((i) => i.domain === DOMAIN) }; };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    for (const [id, email] of [[admin, "price-admin@example.com"], [other, "price-other@example.com"]]) await db.query("insert into auth.users (id, email) values ($1, $2)", [id, email]);
  });
  afterAll(async () => { await clearPriceFixture(db); await db.query("delete from auth.users where id = any($1)", [[admin, other]]); await db.end(); });
  beforeEach(async () => { f = await priceFixture(db); await db.query("delete from public.price_match_log where admin_id = any($1)", [[admin, other]]); });

  it("lists proposed matches highest confidence first, each side in the same four fields with what differs", async () => {
    const a = await f.add({ title: 'Northpoint Drift Doctor 8" Greenish Slice' }), b = await f.add({ title: 'Drift Doctor 10" Blue Slyce', vendor: "Harbor Test Tackle" });
    await propose(a, "Green Slice", "8 in", 0.7); await propose(b, "Blue Slice", "8 in", 0.85);
    const q = await mine("proposed");
    expect(q.items.map((i) => i.id)).toEqual([b, a]);
    expect(q.items[1]).toMatchObject({
      store: "Harbor Test Tackle", confidence: 0.7, price: 12.49, currency: "USD", candidate_gone: false,
      listing: { brand: MAKER, lure: 'Northpoint Drift Doctor 8" Greenish Slice', size: "8 in", finish: "greenish slice" },
      candidate: { brand: MAKER, lure: "Drift Doctor", size: "8 in", finish: "Green Slice", colorway_id: f.color["Green Slice"], model_size_id: f.size["8 in"] },
      diff: { brand: "same", lure: "same", size: "same", finish: "differs" },
    });
    // The store is the vendor, so no maker is stated; the listing says 10 inch and the proposal is the 8.
    expect(q.items[0]!.diff).toEqual({ brand: "unstated", lure: "same", size: "differs", finish: "differs" });
    expect(q.counts.proposed).toBeGreaterThanOrEqual(2);
  });

  it("Confirm ties the listing by the admin and teaches the colour the store's wording; Undo takes both back", async () => {
    const a = await f.add({ title: 'Northpoint Drift Doctor 8" Greenish Slice' });
    await propose(a, "Green Slice", "8 in", 0.7);
    const today = (await queue(db, "proposed", admin, NOW)).counts.confirmed_today;
    expect(await act(db, admin, { action: "confirm", id: a }, NOW)).toEqual({ ok: true, did: "confirm", alias: "greenish slice", count: 1 });
    expect(await f.row(a)).toMatchObject({ match_status: "confirmed", matched_by: "admin", colorway_id: f.color["Green Slice"], model_size_id: f.size["8 in"], matched_at: NOW });
    expect(await aliases("Green Slice")).toEqual(["greenish slice"]);
    const after = await queue(db, "proposed", admin, NOW);
    expect(after.counts.confirmed_today).toBe(today + 1);
    expect(after.can_undo).toBe(true);
    // The next listing with that wording is an exact match, with no model.
    const next = await f.add({ title: 'Northpoint Drift Doctor 8" Greenish Slice' });
    await matchListings(db, NOW, { storeId: f.store, call: null });
    expect(await f.row(next)).toMatchObject({ match_status: "confirmed", matched_by: "exact" });

    expect(await act(db, admin, { action: "undo" }, NOW)).toMatchObject({ ok: true, did: "undo confirm", count: 1 });
    expect(await f.row(a)).toMatchObject({ match_status: "proposed", matched_by: null, confidence: 0.7, colorway_id: f.color["Green Slice"], model_size_id: f.size["8 in"], matched_at: null });
    expect(await aliases("Green Slice")).toEqual([]);
    expect((await queue(db, "proposed", admin, NOW)).counts.confirmed_today).toBe(today);
    expect(await act(db, admin, { action: "undo" }, NOW)).toEqual({ ok: false, error: "Nothing to undo." });
  });

  it("learns no alias when the store already uses the catalog's words, and never undoes another admin's action", async () => {
    const a = await f.add({ title: "Northpoint Drift Doctor Green Slice" });
    await propose(a, "Green Slice", "8 in", 0.8);
    expect(await act(db, admin, { action: "confirm", id: a }, NOW)).toMatchObject({ ok: true, alias: null });
    expect(await aliases("Green Slice")).toEqual([]);
    expect(await act(db, other, { action: "undo" }, NOW)).toEqual({ ok: false, error: "Nothing to undo." });
    expect((await f.row(a)).match_status).toBe("confirmed");
  });

  it("Reject sends the listing back to the unmatched pool without that candidate", async () => {
    const a = await f.add({ title: 'Northpoint Drift Doctor 8" Greenish Slice' });
    await propose(a, "Green Slice", "8 in", 0.7);
    expect(await act(db, admin, { action: "reject", id: a }, NOW)).toMatchObject({ ok: true, did: "reject" });
    expect(await f.row(a)).toMatchObject({ match_status: "unmatched", colorway_id: null, model_size_id: null, confidence: null, match_tried_version: "exact", rejected_pairs: [`${f.color["Green Slice"]}:${f.size["8 in"]}`] });
    let shown = "";
    await matchListings(db, NOW, { storeId: f.store, call: async ({ user }) => { shown = user; return { candidate: null, confidence: 1 }; } });
    expect((JSON.parse(shown.split("Candidates:\n")[1]!) as { finish: string; size: string }[]).some((c) => c.finish === "Green Slice" && c.size === "8 in")).toBe(false);
    await act(db, admin, { action: "undo" }, NOW);
    expect(await f.row(a)).toMatchObject({ match_status: "proposed", colorway_id: f.color["Green Slice"], rejected_pairs: [] });
  });

  it("Not in catalog files the listing under Catalog gaps, grouped by brand", async () => {
    const a = await f.add({ title: "Northpoint Night Crawler Rig Purple" }), b = await f.add({ title: "Northpoint Night Crawler Rig Red" }), c = await f.add({ title: "Mystery Spoon", vendor: "Otherco" });
    for (const id of [a, b, c]) expect(await act(db, admin, { action: "not_in_catalog", id }, NOW)).toMatchObject({ ok: true });
    expect(await f.row(a)).toMatchObject({ match_status: "rejected", match_note: "not_in_catalog" });
    const q = await queue(db, "gaps", admin, NOW);
    expect(q.gaps.find((g) => g.brand === MAKER)).toEqual({ brand: MAKER, listings: 2, examples: ["Northpoint Night Crawler Rig Purple", "Northpoint Night Crawler Rig Red"] });
    expect(q.gaps.find((g) => g.brand === "Otherco")).toMatchObject({ listings: 1 });
  });

  it("Ignore takes many at once and one Undo brings them all back", async () => {
    const ids = [await f.add({ title: "Northpoint Hat" }), await f.add({ title: "Northpoint Sticker" }), await f.add({ title: "Northpoint Mug" })];
    expect(await act(db, admin, { action: "ignore", ids }, NOW)).toEqual({ ok: true, did: "ignore", alias: null, count: 3 });
    expect((await mine("ignored")).items).toHaveLength(3);
    expect((await mine("unmatched")).items).toHaveLength(0);
    expect(await act(db, admin, { action: "undo" }, NOW)).toMatchObject({ ok: true, count: 3 });
    expect((await mine("unmatched")).items).toHaveLength(3);
  });

  it("Pick other ties the listing to the lure the admin chose, found by words", async () => {
    const a = await f.add({ title: 'Northpoint Drift Doctor 10" Froggy Glow' });
    await propose(a, "Green Slice", "10 in", 0.62);
    const hits = await searchCatalog(db, "northpoint glow frog 10");
    expect(hits).toEqual([{ colorway_id: f.color["Glow Frog"], model_size_id: f.size["10 in"], brand: MAKER, lure: "Drift Doctor", size: "10 in", finish: "Glow Frog" }]);
    expect(await act(db, admin, { action: "pick", id: a, colorway_id: hits[0]!.colorway_id, model_size_id: hits[0]!.model_size_id }, NOW)).toMatchObject({ ok: true, did: "pick", alias: "froggy glow" });
    expect(await f.row(a)).toMatchObject({ match_status: "confirmed", matched_by: "admin", colorway_id: f.color["Glow Frog"], model_size_id: f.size["10 in"] });
    // A colour and a size from two different lures is not a lure.
    const b = await f.add({ title: "Northpoint thing" });
    expect(await act(db, admin, { action: "pick", id: b, colorway_id: f.color["Glow Frog"]!, model_size_id: randomUUID() }, NOW)).toEqual({ ok: false, error: "That lure is not in the catalog." });
    expect(await searchCatalog(db, "   ")).toEqual([]);
  });

  it("says so when the proposed lure was deleted since, and will not confirm it", async () => {
    const a = await f.add({ title: 'Northpoint Drift Doctor 8" Chrome Killer Bee' });
    await propose(a, "Chrome Killer", "8 in", 0.75);
    await db.query("delete from public.colorways where id = $1", [f.color["Chrome Killer"]]);
    const item = (await mine("proposed")).items[0]!;
    expect(item).toMatchObject({ candidate: null, candidate_gone: true, diff: null });
    expect(await act(db, admin, { action: "confirm", id: a }, NOW)).toEqual({ ok: false, error: "The proposed lure was deleted from the catalog. Pick another or reject." });
    expect((await f.row(a)).match_status).toBe("proposed");
  });

  it("refuses what is not a listing", async () => {
    expect(await act(db, admin, { action: "confirm", id: "1; drop table price_listings" }, NOW)).toEqual({ ok: false, error: "That wasn't a listing." });
    expect(await act(db, admin, { action: "confirm", id: randomUUID() }, NOW)).toEqual({ ok: false, error: "That listing is gone." });
    expect(await act(db, admin, { action: "ignore", ids: [] }, NOW)).toEqual({ ok: false, error: "Nothing was selected." });
  });

  it("lists stores with their counts and saves only what is valid", async () => {
    const a = await f.add({ title: 'Northpoint Drift Doctor 8" Green Slice' }); await f.add({ title: "Northpoint Hat" });
    await matchListings(db, NOW, { storeId: f.store, call: null });
    expect((await f.row(a)).match_status).toBe("confirmed");
    const s = (await stores(db)).find((x) => x.domain === DOMAIN)!;
    expect(s).toMatchObject({ name: "Harbor Test Tackle", status: "paused", currency: "USD", listings: 2, matched: 1, flat_shipping_usd: null, free_shipping_min_usd: null, ships_to_us: true, is_house_store: false });
    const saved = await saveStore(db, { id: s.id, name: "Harbor Tackle", flat_shipping_usd: 5.95, free_shipping_min_usd: 75, currency: "CAD", fx_to_usd: 0.73, ships_to_us: false, is_house_store: true });
    expect(saved).toMatchObject({ store: { name: "Harbor Tackle", flat_shipping_usd: 5.95, free_shipping_min_usd: 75, currency: "CAD", fx_to_usd: 0.73, ships_to_us: false, is_house_store: true, listings: 2 } });
    expect(await saveStore(db, { id: s.id, flat_shipping_usd: -1, currency: "EUR", fx_to_usd: 0, status: "blocked" })).toEqual({ problems: ["Flat shipping is a dollar amount from 0 to 999, or empty.", "Currency is USD or CAD.", "The exchange rate is a number above 0, up to 10.", "A store is active or paused."] });
    expect((await stores(db)).find((x) => x.id === s.id)).toMatchObject({ flat_shipping_usd: 5.95, currency: "CAD" });
    expect(await saveStore(db, { id: s.id, flat_shipping_usd: null })).toMatchObject({ store: { flat_shipping_usd: null } });
    expect(await saveStore(db, { id: "nope" })).toEqual({ problems: ["That wasn't a store."] });
  });
});

describe("a store's row in words", () => {
  it("reads shipping as the owner entered it", () => {
    expect(shippingWords({ flat_shipping_usd: 5.95, free_shipping_min_usd: null })).toBe("$5.95 flat");
    expect(shippingWords({ flat_shipping_usd: null, free_shipping_min_usd: 75 })).toBe("Free over $75");
    expect(shippingWords({ flat_shipping_usd: 5.95, free_shipping_min_usd: 99.5 })).toBe("$5.95 flat, Free over $99.50");
    expect(shippingWords({ flat_shipping_usd: 0, free_shipping_min_usd: null })).toBe("Free shipping");
    expect(shippingWords({ flat_shipping_usd: null, free_shipping_min_usd: null })).toBeNull();
  });
  it("calls a sync late past 36 hours, for an active store", () => {
    expect(syncLate({ status: "active", last_synced_at: "2026-12-15T04:00:00Z" }, NOW)).toBe(false);
    expect(syncLate({ status: "active", last_synced_at: "2026-12-15T02:59:00Z" }, NOW)).toBe(true);
    expect(syncLate({ status: "active", last_synced_at: null }, NOW)).toBe(true);
    expect(syncLate({ status: "paused", last_synced_at: null }, NOW)).toBe(false);
    expect(syncedWords("2026-12-16T12:00:00Z", NOW)).toBe("3 hours ago");
    expect(syncedWords("2026-12-13T15:00:00Z", NOW)).toBe("3 days ago");
    expect(syncedWords(null, NOW)).toBe("Never");
  });
});
