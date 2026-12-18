/**
 * The owner's review queue for the port board (docs/PORT-BOARD.md, 6). Pending entries, flagged ones first, oldest
 * first within each group, with both photos at full size behind short-lived addresses. Approve, Approve and mark
 * Weighed, Reject with a reason; every action is logged so Z puts the entry back. The angler's board name, weight and
 * photos are their words and pictures: shown, never acted on.
 */
import { FLAG_WORDS, REJECT_REASONS, SPECIES_NAME, type BoardSpecies, type RejectReason } from "@/lib/board";
import type { Queryable } from "../db";
import type { BoardStore } from "./store";

const READ_SECONDS = 900;
export interface ReviewItem {
  id: string; species: BoardSpecies; species_name: string; port: string; caught_on: string; caught_at: string;
  weight_lb: number; length_in: number | null; released: boolean; board_name: string; created_at: string;
  photo_taken_at: string | null;
  flags: { flag: string; words: string }[];
  /** How many of this angler's entries an admin has approved before. */
  prior_approved: number;
  fish_url: string | null; scale_url: string | null;
}
export interface ReviewQueue { items: ReviewItem[]; pending: number; can_undo: boolean }

export async function reviewQueue(q: Queryable, store: BoardStore, adminId: string): Promise<ReviewQueue> {
  const { rows } = await q.query(
    `select e.id, e.species, o.name as port, to_char(e.caught_on, 'YYYY-MM-DD') as caught_on, coalesce(p.hit_at, p.ended_at) as caught_at,
            e.weight_lb, e.length_in, e.released, e.board_name, e.created_at, e.photo_taken_at, e.flags, e.fish_photo_path, e.scale_photo_path,
            (select count(*) from public.board_entries x where x.user_id = e.user_id and x.status = 'approved')::int as prior_approved
     from public.board_entries e
     join public.ports o on o.id = e.port_id
     join public.passes p on p.id = e.pass_id
     where e.status = 'pending'
     order by (cardinality(e.flags) > 0) desc, e.created_at, e.id
     limit 200`);
  const sign = (path: string | null) => (path ? store.signRead(path, READ_SECONDS).catch(() => null) : Promise.resolve(null));
  const items = await Promise.all(rows.map(async (r) => ({
    id: r.id, species: r.species, species_name: SPECIES_NAME[r.species as BoardSpecies], port: r.port, caught_on: r.caught_on,
    caught_at: new Date(r.caught_at).toISOString(), weight_lb: Number(r.weight_lb), length_in: r.length_in === null ? null : Number(r.length_in),
    released: r.released, board_name: r.board_name, created_at: new Date(r.created_at).toISOString(),
    photo_taken_at: r.photo_taken_at ? new Date(r.photo_taken_at).toISOString() : null,
    flags: (r.flags as string[]).map((flag) => ({ flag, words: FLAG_WORDS[flag] ?? flag })),
    prior_approved: r.prior_approved,
    fish_url: await sign(r.fish_photo_path), scale_url: await sign(r.scale_photo_path),
  })));
  const { rows: [u] } = await q.query("select exists (select 1 from public.board_review_log where admin_id = $1) as can", [adminId]);
  return { items, pending: items.length, can_undo: Boolean(u?.can) };
}

export type ReviewAction = { action: "approve"; id: string } | { action: "weighed"; id: string } | { action: "reject"; id: string; reason: RejectReason } | { action: "undo" };
export type ReviewResult = { ok: true; id: string; status: string } | { ok: false; error: string };

export async function review(q: Queryable, adminId: string, a: ReviewAction, now: Date): Promise<ReviewResult> {
  if (a.action === "undo") return undoLast(q, adminId);
  if (!/^[0-9a-f-]{36}$/i.test(a.id)) return { ok: false, error: "No such entry." };
  if (a.action === "reject" && !REJECT_REASONS.some((r) => r.key === a.reason)) return { ok: false, error: "Pick a reason." };
  const { rows: [before] } = await q.query("select status, weighed, reject_reason, reviewed_by, reviewed_at from public.board_entries where id = $1", [a.id]);
  if (!before) return { ok: false, error: "That entry is gone: its angler deleted it." };
  if (before.status !== "pending") return { ok: false, error: "Someone already reviewed that entry." };
  const status = a.action === "reject" ? "rejected" : "approved";
  await q.query(
    `update public.board_entries set status = $2, weighed = $3, reject_reason = $4, reviewed_by = $5, reviewed_at = $6 where id = $1 and status = 'pending'`,
    [a.id, status, a.action === "weighed", a.action === "reject" ? a.reason : null, adminId, now.toISOString()]);
  await q.query("insert into public.board_review_log (entry_id, admin_id, action, before) values ($1, $2, $3, $4)",
    [a.id, adminId, a.action, JSON.stringify({ ...before, reviewed_at: before.reviewed_at ? new Date(before.reviewed_at).toISOString() : null })]);
  return { ok: true, id: a.id, status };
}

/** Puts the entry this admin last reviewed back as it was. */
export async function undoLast(q: Queryable, adminId: string): Promise<ReviewResult> {
  const { rows: [last] } = await q.query("select id, entry_id, before from public.board_review_log where admin_id = $1 order by id desc limit 1", [adminId]);
  if (!last) return { ok: false, error: "Nothing to undo." };
  const b = last.before as { status: string; weighed: boolean; reject_reason: string | null; reviewed_by: string | null; reviewed_at: string | null };
  await q.query("update public.board_entries set status = $2, weighed = $3, reject_reason = $4, reviewed_by = $5, reviewed_at = $6 where id = $1",
    [last.entry_id, b.status, b.weighed, b.reject_reason, b.reviewed_by, b.reviewed_at]);
  await q.query("delete from public.board_review_log where id = $1", [last.id]);
  return { ok: true, id: last.entry_id, status: b.status };
}
