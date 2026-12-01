/**
 * The angler's account: their answers, and deleting their log or the whole account
 * (docs/ACCOUNTS-PRIVACY.md). Every statement names the angler's id from the sign-in token.
 */
import { PRIVACY_VERSION } from "@/lib/privacy";
import type { Queryable } from "./db";

export type YesNo = "yes" | "no";
export interface Choices { improve_app: YesNo | null; shared_reports: YesNo | null; privacy_version_seen: string | null; answered_at: string | null; home_port: string | null }

export async function readChoices(q: Queryable, userId: string): Promise<Choices> {
  const row = (await q.query("select improve_app, shared_reports, privacy_version_seen, answered_at, home_port from public.angler_choices where user_id = $1", [userId])).rows[0];
  return {
    improve_app: row?.improve_app ?? null, shared_reports: row?.shared_reports ?? null, home_port: row?.home_port ?? null,
    privacy_version_seen: row?.privacy_version_seen ?? null, answered_at: row?.answered_at ? new Date(row.answered_at).toISOString() : null,
  };
}

/** Records the improve-the-app answer, and the privacy page version shown with it. */
export async function saveImproveApp(q: Queryable, userId: string, answer: YesNo, now: Date): Promise<void> {
  await q.query(
    `insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, $2, $3, $4)
     on conflict (user_id) do update set improve_app = excluded.improve_app, privacy_version_seen = excluded.privacy_version_seen, answered_at = excluded.answered_at`,
    [userId, answer, PRIVACY_VERSION, now]);
}

/** The home port, set from a port page or the lake map; null clears it. */
export async function saveHomePort(q: Queryable, userId: string, port: string | null): Promise<void> {
  await q.query(
    `insert into public.angler_choices (user_id, home_port) values ($1, $2)
     on conflict (user_id) do update set home_port = excluded.home_port`, [userId, port]);
}

/**
 * Records the shared-catch answer (docs/REPORTS-SCREEN.md). Yes puts the angler's catches at a port into that
 * port's grouped row, counted with at least two other anglers' and never named. Only ever asked in My data.
 */
export async function saveSharedReports(q: Queryable, userId: string, answer: YesNo, now: Date): Promise<void> {
  await q.query(
    `insert into public.angler_choices (user_id, shared_reports, privacy_version_seen, answered_at) values ($1, $2, $3, $4)
     on conflict (user_id) do update set shared_reports = excluded.shared_reports, privacy_version_seen = excluded.privacy_version_seen, answered_at = coalesce(public.angler_choices.answered_at, excluded.answered_at)`,
    [userId, answer, PRIVACY_VERSION, now]);
}

/**
 * The log's rows, as data-changing parts of one statement, so a deletion happens whole or not at all.
 * Readings are counted on their own, before a trip's readings could go with the trip.
 */
const LOG_PARTS = `
  probes as (delete from public.probe_readings where user_id = $1 returning 1),
  notes as (delete from public.notes where user_id = $1 returning 1),
  recs as (delete from public.recommendations where user_id = $1 returning 1),
  conflicts as (delete from public.rule_conflicts where user_id = $1 returning 1),
  trips as (delete from public.trips where user_id = $1 returning 1)`;

/** Delete my log: trips with their passes, probe readings, notes, recommendations given and the rule conflicts they raised. The account and its answers stay. */
export async function deleteLog(q: Queryable, userId: string) {
  const row = (await q.query(`with ${LOG_PARTS}
    select (select count(*) from trips)::int as trips, (select count(*) from probes)::int as probes,
           (select count(*) from notes)::int as notes, (select count(*) from recs)::int as recommendations`, [userId])).rows[0];
  await q.query("select public.refresh_personal_results()");
  return row as { trips: number; probes: number; notes: number; recommendations: number };
}

/**
 * Delete my account: the log, the angler's own unapproved color submissions and photos, their
 * answers, and the sign-in itself; anything else tied to the sign-in goes with it by the foreign
 * keys. False when there was no such account.
 */
export async function deleteAccount(q: Queryable, userId: string): Promise<boolean> {
  const row = (await q.query(`with ${LOG_PARTS},
    photos as (delete from public.lure_photos where uploaded_by = $1 returning 1),
    colors as (delete from public.colorways where submitted_by = $1 and not approved returning 1),
    choices as (delete from public.angler_choices where user_id = $1 returning 1),
    account as (delete from auth.users where id = $1 returning 1)
    select (select count(*) from account)::int as gone`, [userId])).rows[0];
  await q.query("select public.refresh_personal_results()");
  return row.gone > 0;
}
