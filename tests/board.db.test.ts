/** The port board, phase A (docs/PORT-BOARD.md): sending a fish, the limits, the photos, the access rules and review. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RECORD_MESSAGE } from "../src/lib/board";
import { deleteAccount, deleteLog } from "../src/server/account";
import { review, reviewQueue } from "../src/server/board/admin";
import { boardLimits, deleteEntry, fishForBoard, myEntries, removeBoardFiles, saveBoardName, submitEntry, uploadSlots, type EntryInput } from "../src/server/board/entries";
import { carriesMetadata } from "../src/server/board/photos";
import { memoryBoardStore } from "../src/server/board/store";
import { applyOps } from "../src/server/log/sync";

const url = process.env.DATABASE_URL;
const NOW = new Date("2026-08-30T15:00:00Z");

/** A photo straight off a phone: 2400 × 1600, with a camera name, a capture time and GPS coordinates on board. */
async function phonePhoto(): Promise<Uint8Array> {
  return new Uint8Array(await sharp({ create: { width: 2400, height: 1600, channels: 3, background: { r: 40, g: 90, b: 120 } } }).jpeg()
    .withExif({ IFD0: { Make: "TestCam" }, IFD2: { DateTimeOriginal: "2026:08:28 06:42:10" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "43/1 3/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "86/1 14/1 0/1" } })
    .toBuffer());
}

describe.skipIf(!url)("the port board, phase A", () => {
  let db: pg.Client;
  const A = randomUUID(), B = randomUUID(), ADMIN = randomUUID();
  let store: ReturnType<typeof memoryBoardStore>;
  let portId: string;
  const wipe = () => db.query("delete from auth.users where email like 'board-test-%'");
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    portId = (await db.query("select id from public.ports where name = 'Grand Haven'")).rows[0].id;
  });
  afterAll(async () => { await wipe(); await db.end(); });
  beforeEach(async () => {
    await wipe();
    store = memoryBoardStore();
    await db.query("insert into auth.users (id, email) values ($1, 'board-test-a@example.com'), ($2, 'board-test-b@example.com'), ($3, 'board-test-admin@example.com')", [A, B, ADMIN]);
    await db.query("insert into public.app_admins (user_id) values ($1)", [ADMIN]);
  });

  /** A landed fish in the angler's log. */
  async function fish(user: string, opts: { species?: string | null; outcome?: string; at?: string } = {}): Promise<string> {
    const at = opts.at ?? "2026-08-28T10:42:00Z";
    const { rows: [t] } = await db.query("insert into public.trips (user_id, port_id, started_at) values ($1, $2, $3) returning id", [user, portId, at]);
    const { rows: [p] } = await db.query(
      "insert into public.passes (trip_id, started_at, ended_at, lure_type, outcome, hit_at, species) values ($1, $2, $2, 'spoon', $3, $4, $5) returning id",
      [t.id, at, opts.outcome ?? "landed", (opts.outcome ?? "landed") === "no_hit" ? null : at, opts.species === undefined ? "chinook" : opts.species]);
    return p.id;
  }
  /** Uploads photos as the phone would, to fresh signed paths. */
  async function upload(user: string, n = 1): Promise<string[]> {
    const slots = await uploadSlots(store, user, n);
    for (const s of slots) await store.put(s.path, await phonePhoto(), "image/jpeg");
    return slots.map((s) => s.path);
  }
  async function send(user: string, pass: string, over: Partial<EntryInput> = {}) {
    const [fishPhoto, scale] = await upload(user, 2);
    return submitEntry(db, store, user, { pass_id: pass, weight_lb: 16.2, released: false, fish_photo: fishPhoto!, scale_photo: scale!, board_name: "Evan P.", consent: true, ...over }, NOW);
  }

  it("sends a landed fish: pending, flags worked out on the server, the board name kept, photos re-encoded with no location", async () => {
    const pass = await fish(A);
    const out = await send(A, pass, { photo_taken_at: "2026-08-28T10:50:00Z" });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.entry).toMatchObject({ species: "chinook", port: "Grand Haven", caught_on: "2026-08-28", weight_lb: 16.2, status: "pending", weighed: false, board_name: "Evan P." });
    const { rows: [e] } = await db.query("select * from public.board_entries where id = $1", [out.entry.id]);
    expect(e).toMatchObject({ season: 2026, flags: [], status: "pending" });
    // Both kept photos: no Exif, no GPS, no XMP, at most 1600 px; the uploads are gone.
    const kept = [...store.files.keys()];
    expect(kept.sort()).toEqual([e.fish_photo_path, e.scale_photo_path].sort());
    for (const path of kept) {
      const bytes = store.files.get(path)!.bytes;
      expect(await carriesMetadata(bytes)).toBe(false);
      const m = await sharp(bytes).metadata();
      expect(Math.max(m.width!, m.height!)).toBeLessThanOrEqual(1600);
      expect(m.format).toBe("jpeg");
    }
    expect(kept.some((p) => p.startsWith("incoming/"))).toBe(false);
    expect((await db.query("select board_name from public.profiles where user_id = $1", [A])).rows[0].board_name).toBe("Evan P.");
  });

  it("refuses a weight above the state record or under 1.0 lb with the right words, and flags a closer-look weight", async () => {
    expect(await send(A, await fish(A), { weight_lb: 48.0 })).toEqual({ ok: false, status: 400, error: RECORD_MESSAGE });
    expect(await send(A, await fish(A), { weight_lb: 0.8 })).toEqual({ ok: false, status: 400, error: "A fish has to weigh at least 1.0 lb to go on the board." });
    const heavy = await send(A, await fish(A), { weight_lb: 36.4 });
    expect(heavy.ok).toBe(true);
    expect((await db.query("select flags from public.board_entries where user_id = $1", [A])).rows[0].flags).toEqual(["heavy"]);
    // Refused sends keep nothing: only the one entry's two photos are stored.
    expect(store.files.size).toBe(2);
  });

  it("reads the limits from the thresholds, so the owner can change them without a deploy", async () => {
    await db.query("update public.thresholds set value = '30'::jsonb where name = 'board_record_lb_chinook'");
    try {
      expect((await boardLimits(db)).record.chinook).toBe(30);
      expect(await send(A, await fish(A), { weight_lb: 31 })).toMatchObject({ ok: false, error: RECORD_MESSAGE });
    } finally { await db.query("update public.thresholds set value = '47.86'::jsonb where name = 'board_record_lb_chinook'"); }
  });

  it("flags a photo taken more than 24 hours from the logged catch", async () => {
    const out = await send(A, await fish(A), { photo_taken_at: "2026-08-29T11:00:00Z" });
    expect(out.ok).toBe(true);
    expect((await db.query("select flags from public.board_entries where user_id = $1", [A])).rows[0].flags).toEqual(["date_mismatch"]);
  });

  it("takes only the angler's own landed board fish, in the 30-day window, once", async () => {
    expect(await send(B, await fish(A))).toEqual({ ok: false, status: 404, error: "That fish isn't in your log." });
    expect(await send(A, await fish(A, { outcome: "hit" }))).toMatchObject({ ok: false, error: "Only a landed fish can go on the board." });
    expect(await send(A, await fish(A, { species: "walleye" }))).toMatchObject({ ok: false, status: 409 });
    expect(await send(A, await fish(A, { species: null }))).toMatchObject({ ok: false, status: 409 });
    expect(await send(A, await fish(A, { at: "2026-07-01T12:00:00Z" }))).toMatchObject({ ok: false, error: "Fish go on the board within 30 days of the catch." });
    const pass = await fish(A);
    expect((await send(A, pass)).ok).toBe(true);
    expect(await send(A, pass)).toMatchObject({ ok: false, status: 409, error: "This fish is already sent. Delete it under My board entries to send it again." });
    expect((await fishForBoard(db, A, pass, NOW))!.entry!.status).toBe("pending");
  });

  it("refuses a photo path the server didn't hand this angler, and a board name with a link", async () => {
    const [theirs] = await upload(B);
    expect(await send(A, await fish(A), { fish_photo: theirs!, scale_photo: null })).toMatchObject({ ok: false, error: "That photo wasn't uploaded from this account. Add it again." });
    expect(await send(A, await fish(A), { board_name: "www.mycharter.com" })).toMatchObject({ ok: false, error: "Board name: Leave out links and web addresses." });
    expect(await saveBoardName(db, A, "  Sea Hawk II ")).toEqual({ ok: true, name: "Sea Hawk II" });
  });

  it("access rules: an angler reads only their own entries, never another's pending one; nobody but the server writes", async () => {
    const out = await send(A, await fish(A));
    if (!out.ok) throw new Error(out.error);
    const as = async (who: string | null, fn: () => Promise<unknown>) => {
      await db.query("begin");
      try {
        if (who) { await db.query("select set_config('request.jwt.claim.sub', $1, true)", [who]); await db.query("set local role authenticated"); } else await db.query("set local role anon");
        return await fn();
      } finally { await db.query("rollback"); }
    };
    // B sees none of A's rows, scale photo path included.
    expect(await as(B, async () => (await db.query("select * from public.board_entries")).rows)).toEqual([]);
    // A sees their own.
    expect(await as(A, async () => (await db.query("select id, status from public.board_entries")).rows)).toEqual([{ id: out.entry.id, status: "pending" }]);
    // A can't approve, badge or unflag their own entry, can't insert one directly, and can't delete it around the server.
    await expect(as(A, () => db.query("update public.board_entries set status = 'approved', weighed = true where id = $1", [out.entry.id]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(as(A, () => db.query("update public.board_entries set flags = '{}' where id = $1", [out.entry.id]))).resolves.toMatchObject({ rowCount: 0 });
    await expect(as(A, () => db.query("update public.board_entries set weight_lb = 40 where id = $1", [out.entry.id]))).rejects.toThrow(/permission denied/);
    await expect(as(A, () => db.query("insert into public.board_entries (user_id, pass_id, port_id, species, season, caught_on, weight_lb, board_name, fish_photo_path, consent_at) select $1, pass_id, port_id, species, season, caught_on, 10, 'x x', 'p', now() from public.board_entries limit 1", [A]))).rejects.toThrow(/permission denied/);
    await expect(as(A, () => db.query("delete from public.board_entries where id = $1", [out.entry.id]))).rejects.toThrow(/permission denied/);
    await expect(as(null, () => db.query("select * from public.board_entries"))).rejects.toThrow(/permission denied/);
    await expect(as(A, () => db.query("select * from public.board_review_log"))).rejects.toThrow(/permission denied/);
    // An admin reads and reviews everything.
    expect(await as(ADMIN, async () => (await db.query("select count(*)::int as n from public.board_entries")).rows[0].n)).toBe(1);
    await expect(as(ADMIN, () => db.query("update public.board_entries set status = 'approved', reviewed_by = $2 where id = $1", [out.entry.id, ADMIN]))).resolves.toMatchObject({ rowCount: 1 });
  });

  it("My entries shows each status; Delete takes the rows and both photos at once", async () => {
    const out = await send(A, await fish(A));
    if (!out.ok) throw new Error(out.error);
    const mine = await myEntries(db, store, A);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.fish_url).toMatch(/^memory:\/\/read\/entries\//);
    expect(await myEntries(db, store, B)).toEqual([]);
    expect(await deleteEntry(db, store, B, out.entry.id)).toBe(false);
    expect(store.files.size).toBe(2);
    expect(await deleteEntry(db, store, A, out.entry.id)).toBe(true);
    expect(store.files.size).toBe(0);
    expect((await db.query("select count(*)::int as n from public.board_entries where user_id = $1", [A])).rows[0].n).toBe(0);
  });

  it("deleting a pass, the log or the account takes the entries and their photos", async () => {
    const one = await send(A, await fish(A));
    const two = await send(A, await fish(A));
    if (!one.ok || !two.ok) throw new Error("not sent");
    const pass = (await db.query("select pass_id from public.board_entries where id = $1", [one.entry.id])).rows[0].pass_id;
    await applyOps(db, A, [{ type: "pass_delete", id: pass }], NOW, { removePhotos: (p) => store.remove(p) });
    expect(store.files.size).toBe(2);
    expect((await db.query("select count(*)::int as n from public.board_entries where user_id = $1", [A])).rows[0].n).toBe(1);
    // Delete my log: the route removes the files first, then the rows cascade.
    await removeBoardFiles(db, store, A);
    await deleteLog(db, A);
    expect(store.files.size).toBe(0);
    expect((await db.query("select count(*)::int as n from public.board_entries where user_id = $1", [A])).rows[0].n).toBe(0);
    // Delete my account does the same for everything left.
    const three = await send(A, await fish(A));
    if (!three.ok) throw new Error(three.error);
    await removeBoardFiles(db, store, A);
    await deleteAccount(db, A);
    expect(store.files.size).toBe(0);
    expect((await db.query("select count(*)::int as n from public.board_entries where user_id = $1", [A])).rows[0].n).toBe(0);
  });

  it("the review queue: flagged first, then oldest; approve, weighed, reject with a reason, and Z puts it back", async () => {
    const plain = await send(A, await fish(A));
    const heavy = await send(B, await fish(B), { weight_lb: 36.0 });
    const later = await send(A, await fish(A));
    if (!plain.ok || !heavy.ok || !later.ok) throw new Error("not sent");
    const q = await reviewQueue(db, store, ADMIN);
    expect(q.items.map((i) => i.id)).toEqual([heavy.entry.id, plain.entry.id, later.entry.id]);
    expect(q.items[0]!.flags).toEqual([{ flag: "heavy", words: "At or above the closer-look weight for this fish." }]);
    expect(q.items[0]!.fish_url).toMatch(/^memory:/);
    expect(q.items[0]!.scale_url).toMatch(/^memory:/);
    expect(q.can_undo).toBe(false);

    expect(await review(db, ADMIN, { action: "weighed", id: heavy.entry.id }, NOW)).toEqual({ ok: true, id: heavy.entry.id, status: "approved" });
    expect(await review(db, ADMIN, { action: "reject", id: plain.entry.id, reason: "photo_unclear" }, NOW)).toMatchObject({ ok: true, status: "rejected" });
    expect(await review(db, ADMIN, { action: "approve", id: plain.entry.id }, NOW)).toEqual({ ok: false, error: "Someone already reviewed that entry." });
    const mine = await myEntries(db, store, A);
    expect(mine.find((e) => e.id === plain.entry.id)).toMatchObject({ status: "rejected", reject_reason: "Photo unclear" });
    expect((await db.query("select weighed, reviewed_by from public.board_entries where id = $1", [heavy.entry.id])).rows[0]).toEqual({ weighed: true, reviewed_by: ADMIN });
    // Z undoes the reject, then the Weighed approval.
    expect(await review(db, ADMIN, { action: "undo" }, NOW)).toEqual({ ok: true, id: plain.entry.id, status: "pending" });
    expect(await review(db, ADMIN, { action: "undo" }, NOW)).toEqual({ ok: true, id: heavy.entry.id, status: "pending" });
    expect((await db.query("select weighed, reviewed_by, reject_reason from public.board_entries where id = any($1)", [[heavy.entry.id, plain.entry.id]])).rows).toEqual([{ weighed: false, reviewed_by: null, reject_reason: null }, { weighed: false, reviewed_by: null, reject_reason: null }]);
    expect(await review(db, ADMIN, { action: "undo" }, NOW)).toEqual({ ok: false, error: "Nothing to undo." });
    // The previously-approved count shows for each angler.
    await review(db, ADMIN, { action: "approve", id: plain.entry.id }, NOW);
    expect((await reviewQueue(db, store, ADMIN)).items.find((i) => i.id === later.entry.id)!.prior_approved).toBe(1);
  });

  it("20 entries reviewed by keyboard actions in well under 90 seconds of server time", async () => {
    for (let i = 0; i < 20; i++) await send(i % 2 ? A : B, await fish(i % 2 ? A : B));
    const q = await reviewQueue(db, store, ADMIN);
    const t0 = Date.now();
    for (const [i, item] of q.items.entries()) await review(db, ADMIN, i % 3 === 2 ? { action: "reject", id: item.id, reason: "other" } : { action: i % 3 ? "weighed" : "approve", id: item.id }, NOW);
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect((await reviewQueue(db, store, ADMIN)).items).toEqual([]);
  });
});
