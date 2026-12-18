/**
 * The angler's side of the port board, phase A (docs/PORT-BOARD.md, 2 to 5): sending a logged fish for review, the
 * board name, My board entries and Delete. Every statement names the angler from the sign-in token, because the
 * server's connection bypasses row-level security. Where on the lake a fish was caught is never read here: the
 * port is the only place an entry carries.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { BOARD_DEFAULTS, BOARD_SPECIES, boardNameProblem, captureFlag, checkWeight, dateProblem, dayIn, isBoardSpecies, REJECT_REASONS, seasonOf, SPECIES_NAME, type BoardLimits, type BoardSpecies, type EntryStatus } from "@/lib/board";
import type { Queryable } from "../db";
import { cleanPhoto, PhotoRefused } from "./photos";
import { entryPath, incomingPath, isOwnIncoming, type BoardStore } from "./store";

const READ_SECONDS = 600;

/** The live limits from the thresholds table, each falling back to the spec's value. */
export async function boardLimits(q: Queryable): Promise<BoardLimits> {
  const { rows } = await q.query("select name, value from public.thresholds where name like 'board\\_%'");
  const v = new Map(rows.map((r) => [r.name as string, typeof r.value === "number" ? r.value : Number(r.value)]));
  const num = (name: string, d: number) => { const x = v.get(name); return typeof x === "number" && Number.isFinite(x) ? x : d; };
  const per = (prefix: string, d: Record<BoardSpecies, number>) => Object.fromEntries(BOARD_SPECIES.map((s) => [s, num(`${prefix}${s}`, d[s])])) as Record<BoardSpecies, number>;
  return {
    record: per("board_record_lb_", BOARD_DEFAULTS.record), closer: per("board_closer_lb_", BOARD_DEFAULTS.closer),
    min_lb: num("board_min_lb", BOARD_DEFAULTS.min_lb), max_age_days: num("board_max_age_days", BOARD_DEFAULTS.max_age_days), photo_hours: num("board_photo_hours", BOARD_DEFAULTS.photo_hours),
  };
}

export interface FishForBoard {
  pass_id: string; species: string | null; port: string; port_id: string; time_zone: string;
  caught_at: string; caught_on: string; said_weight_lb: number | null;
  entry: { id: string; status: EntryStatus } | null;
  board_name: string | null;
  /** Why this fish can't be sent, or null. */
  problem: string | null;
}

/** One of the angler's own landed fish, as the Add your fish screen shows it, with whether it can go on a board. */
export async function fishForBoard(q: Queryable, userId: string, passId: string, now: Date): Promise<FishForBoard | null> {
  if (!/^[0-9a-f-]{36}$/i.test(passId)) return null;
  const { rows: [r] } = await q.query(
    `select p.id as pass_id, p.species, p.outcome, coalesce(p.hit_at, p.ended_at) as caught_at, p.weight_lb,
            o.name as port, o.id as port_id, o.time_zone,
            e.id as entry_id, e.status as entry_status, pr.board_name
     from public.passes p
     join public.trips t on t.id = p.trip_id and t.user_id = $1
     join public.ports o on o.id = t.port_id
     left join public.board_entries e on e.pass_id = p.id
     left join public.profiles pr on pr.user_id = $1
     where p.id = $2`, [userId, passId]);
  if (!r) return null;
  const caughtAt = new Date(r.caught_at as Date).toISOString();
  const caughtOn = dayIn(new Date(caughtAt), r.time_zone as string);
  const limits = await boardLimits(q);
  const problem = r.outcome !== "landed" ? "Only a landed fish can go on the board."
    : !isBoardSpecies(r.species as string | null) ? "Only chinook, coho, lake trout, steelhead and brown trout go on the board. Set the species on this fish first."
    : r.entry_id ? "This fish is already sent. Delete it under My board entries to send it again."
    : dateProblem(caughtOn, now, r.time_zone as string, limits.max_age_days);
  return {
    pass_id: r.pass_id, species: r.species, port: r.port, port_id: r.port_id, time_zone: r.time_zone, caught_at: caughtAt, caught_on: caughtOn,
    said_weight_lb: r.weight_lb === null ? null : Number(r.weight_lb),
    entry: r.entry_id ? { id: r.entry_id, status: r.entry_status } : null,
    board_name: r.board_name ?? null, problem,
  };
}

/** One signed upload address per photo, at a fresh path under the angler's own incoming folder. */
export async function uploadSlots(store: BoardStore, userId: string, count: number): Promise<{ path: string; url: string }[]> {
  const n = Math.max(1, Math.min(2, Math.floor(count)));
  return Promise.all(Array.from({ length: n }, async () => { const path = incomingPath(userId, randomUUID()); return { path, ...(await store.signUpload(path)) }; }));
}

export const entryInput = z.object({
  pass_id: z.string().uuid(),
  weight_lb: z.number().finite(),
  length_in: z.number().finite().min(5).max(70).nullable().optional(),
  released: z.boolean(),
  fish_photo: z.string().max(200),
  scale_photo: z.string().max(200).nullable().optional(),
  photo_taken_at: z.string().max(40).nullable().optional(),
  board_name: z.string().max(60),
  consent: z.literal(true),
}).strict();
export type EntryInput = z.infer<typeof entryInput>;

export interface MyEntry {
  id: string; species: BoardSpecies; species_name: string; port: string; caught_on: string;
  weight_lb: number; length_in: number | null; released: boolean; board_name: string;
  status: EntryStatus; weighed: boolean; reject_reason: string | null; created_at: string;
  fish_url: string | null;
}
export type SubmitResult = { ok: true; entry: MyEntry } | { ok: false; status: number; error: string };

/** Sends a logged fish for review. Nothing is public until an admin approves it (phase B shows approved ones). */
export async function submitEntry(q: Queryable, store: BoardStore, userId: string, input: EntryInput, now: Date): Promise<SubmitResult> {
  const out = await submit(q, store, userId, input, now);
  // A refused send keeps nothing: the photos it uploaded are removed too.
  if (!out.ok) await store.remove([input.fish_photo, input.scale_photo ?? ""].filter((p) => p && isOwnIncoming(userId, p))).catch(() => undefined);
  return out;
}
async function submit(q: Queryable, store: BoardStore, userId: string, input: EntryInput, now: Date): Promise<SubmitResult> {
  const fish = await fishForBoard(q, userId, input.pass_id, now);
  if (!fish) return { ok: false, status: 404, error: "That fish isn't in your log." };
  if (fish.problem) return { ok: false, status: 409, error: fish.problem };
  const species = fish.species as BoardSpecies;
  const limits = await boardLimits(q);
  const weight = checkWeight(species, input.weight_lb, limits);
  if (!weight.ok) return { ok: false, status: 400, error: weight.error };
  const nameProblem = boardNameProblem(input.board_name);
  if (nameProblem) return { ok: false, status: 400, error: `Board name: ${nameProblem}` };
  const boardName = input.board_name.trim();
  for (const p of [input.fish_photo, input.scale_photo ?? null]) if (p !== null && !isOwnIncoming(userId, p)) return { ok: false, status: 400, error: "That photo wasn't uploaded from this account. Add it again." };
  if (input.scale_photo === input.fish_photo) return { ok: false, status: 400, error: "Use two different photos." };
  const takenAt = input.photo_taken_at && Number.isFinite(Date.parse(input.photo_taken_at)) ? new Date(input.photo_taken_at).toISOString() : null;

  // The photos: read what the phone uploaded, re-encode it with no metadata, keep it under the entry, drop the upload.
  const id = randomUUID();
  const kept: string[] = [];
  const keep = async (from: string, which: "fish" | "scale") => {
    const raw = await store.get(from);
    if (!raw) throw new PhotoRefused(which === "fish" ? "The fish photo didn't arrive. Add it again." : "The scale photo didn't arrive. Add it again.");
    const to = entryPath(userId, id, which);
    await store.put(to, await cleanPhoto(raw), "image/jpeg");
    kept.push(to);
    return to;
  };
  let fishPath: string, scalePath: string | null = null;
  try {
    fishPath = await keep(input.fish_photo, "fish");
    if (input.scale_photo) scalePath = await keep(input.scale_photo, "scale");
  } catch (err) {
    await store.remove(kept).catch(() => undefined);
    if (err instanceof PhotoRefused) return { ok: false, status: 400, error: err.message };
    throw err;
  }
  const flags: string[] = [...weight.flags];
  if (captureFlag(takenAt, fish.caught_at, limits.photo_hours)) flags.push("date_mismatch");
  try {
    await q.query(
      `insert into public.board_entries (id, user_id, pass_id, port_id, species, season, caught_on, weight_lb, length_in, released, board_name,
         fish_photo_path, scale_photo_path, photo_taken_at, flags, consent_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [id, userId, fish.pass_id, fish.port_id, species, seasonOf(fish.caught_on), fish.caught_on, input.weight_lb, input.length_in ?? null, input.released, boardName,
        fishPath, scalePath, takenAt, flags, now.toISOString()]);
    await q.query(
      `insert into public.profiles (user_id, board_name) values ($1, $2)
       on conflict (user_id) do update set board_name = excluded.board_name`, [userId, boardName]);
  } catch (err) {
    await store.remove(kept).catch(() => undefined);
    if ((err as { code?: string }).code === "23505") return { ok: false, status: 409, error: "This fish is already sent. Delete it under My board entries to send it again." };
    throw err;
  }
  await store.remove([input.fish_photo, ...(input.scale_photo ? [input.scale_photo] : [])]).catch(() => undefined);
  const mine = await myEntries(q, store, userId);
  return { ok: true, entry: mine.find((e) => e.id === id)! };
}

const REASON_LABEL = Object.fromEntries(REJECT_REASONS.map((r) => [r.key, r.label])) as Record<string, string>;

/** The angler's own entries, newest first, with a short-lived address for each fish photo. */
export async function myEntries(q: Queryable, store: BoardStore, userId: string): Promise<MyEntry[]> {
  const { rows } = await q.query(
    `select e.id, e.species, o.name as port, to_char(e.caught_on, 'YYYY-MM-DD') as caught_on, e.weight_lb, e.length_in, e.released, e.board_name,
            e.status, e.weighed, e.reject_reason, e.created_at, e.fish_photo_path
     from public.board_entries e join public.ports o on o.id = e.port_id
     where e.user_id = $1 order by e.created_at desc`, [userId]);
  return Promise.all(rows.map(async (r) => ({
    id: r.id, species: r.species, species_name: SPECIES_NAME[r.species as BoardSpecies], port: r.port, caught_on: r.caught_on,
    weight_lb: Number(r.weight_lb), length_in: r.length_in === null ? null : Number(r.length_in), released: r.released, board_name: r.board_name,
    status: r.status, weighed: r.weighed, reject_reason: r.reject_reason ? REASON_LABEL[r.reject_reason] ?? "Other" : null,
    created_at: new Date(r.created_at).toISOString(),
    fish_url: await store.signRead(r.fish_photo_path, READ_SECONDS).catch(() => null),
  })));
}

/** Deletes one of the angler's own entries and both its photos at once. False when it isn't theirs. */
export async function deleteEntry(q: Queryable, store: BoardStore, userId: string, id: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const { rows: [r] } = await q.query("delete from public.board_entries where id = $1 and user_id = $2 returning fish_photo_path, scale_photo_path", [id, userId]);
  if (!r) return false;
  await store.remove([r.fish_photo_path, r.scale_photo_path].filter(Boolean));
  return true;
}

/**
 * The photo files of every entry an angler has, or of those tied to the passes about to go. Called before Delete my
 * log and Delete my account, whose row deletes cascade to the entries but can't reach the files.
 */
export async function removeBoardFiles(q: Queryable, store: BoardStore, userId: string): Promise<number> {
  const { rows } = await q.query("select fish_photo_path, scale_photo_path from public.board_entries where user_id = $1", [userId]);
  const paths = rows.flatMap((r) => [r.fish_photo_path, r.scale_photo_path].filter(Boolean)) as string[];
  if (paths.length) await store.remove(paths);
  return paths.length;
}

export async function readBoardName(q: Queryable, userId: string): Promise<string | null> {
  const { rows: [r] } = await q.query("select board_name from public.profiles where user_id = $1", [userId]);
  return r?.board_name ?? null;
}
export async function saveBoardName(q: Queryable, userId: string, raw: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const problem = boardNameProblem(raw);
  if (problem) return { ok: false, error: problem };
  const name = raw.trim();
  await q.query(`insert into public.profiles (user_id, board_name) values ($1, $2) on conflict (user_id) do update set board_name = excluded.board_name`, [userId, name]);
  return { ok: true, name };
}
