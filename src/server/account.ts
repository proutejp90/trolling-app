/**
 * The angler's account: their answers, and deleting their log or the whole account
 * (docs/ACCOUNTS-PRIVACY.md). Every statement names the angler's id from the sign-in token.
 */
import { PRIVACY_VERSION } from "@/lib/privacy";
import { REPORTER_HASH_SQL } from "./catches";
import type { Queryable } from "./db";

export type YesNo = "yes" | "no";
export interface Choices { improve_app: YesNo | null; shared_reports: YesNo | null; privacy_version_seen: string | null; answered_at: string | null; home_port: string | null; recaps: "on" | "off" | null; last_port_by_lake: Record<string, string> }

export async function readChoices(q: Queryable, userId: string): Promise<Choices> {
  const row = (await q.query("select improve_app, shared_reports, privacy_version_seen, answered_at, home_port, recaps from public.angler_choices where user_id = $1", [userId])).rows[0];
  const last = (await q.query("select last_port_by_lake from public.profiles where user_id = $1", [userId])).rows[0]?.last_port_by_lake;
  return {
    last_port_by_lake: last && typeof last === "object" ? (last as Record<string, string>) : {},
    improve_app: row?.improve_app ?? null, shared_reports: row?.shared_reports ?? null, home_port: row?.home_port ?? null, recaps: row?.recaps ?? null,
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

/** Trip recaps on or off (docs/VOICE-AND-RECAP.md, part 2). Off, no recap is written and no model call is made. */
export async function saveRecaps(q: Queryable, userId: string, value: "on" | "off"): Promise<void> {
  await q.query(
    `insert into public.angler_choices (user_id, recaps) values ($1, $2)
     on conflict (user_id) do update set recaps = excluded.recaps`, [userId, value]);
}

/** The port last used on each lake (docs/LAKES-WALLEYE-SPEC.md, 2). Only real lakes and real ports on them are kept. */
export async function saveLastPorts(q: Queryable, userId: string, last: Record<string, string>): Promise<void> {
  const { rows } = await q.query("select name, lake from public.ports where active and name = any($1)", [Object.values(last)]);
  const kept = Object.fromEntries(Object.entries(last).filter(([lake, name]) => rows.some((r) => r.name === name && r.lake === lake)));
  await q.query(
    `insert into public.profiles (user_id, last_port_by_lake) values ($1, $2::jsonb)
     on conflict (user_id) do update set last_port_by_lake = excluded.last_port_by_lake`, [userId, JSON.stringify(kept)]);
}

/** The home port, set from a port page or the lake map; null clears it. */
export async function saveHomePort(q: Queryable, userId: string, port: string | null): Promise<void> {
  await q.query(
    `insert into public.angler_choices (user_id, home_port) values ($1, $2)
     on conflict (user_id) do update set home_port = excluded.home_port`, [userId, port]);
  // The profile's default port is the same port (docs/SETUP-FLOW-SPEC.md, Data model).
  await q.query(
    `insert into public.profiles (user_id, default_port_id) values ($1, (select id from public.ports where name = $2))
     on conflict (user_id) do update set default_port_id = excluded.default_port_id`, [userId, port]);
}

/**
 * The "Share my catches" switch (docs/PORT-MAP-REPORTS.md, 5.3). Yes shares each fish logged from now on, in coarse
 * terms and never named (src/server/catches.ts); fish caught before it was turned on are never shared. No stops new
 * shares at once; what was shared stays until the angler deletes it.
 */
export async function saveSharedReports(q: Queryable, userId: string, answer: YesNo, now: Date): Promise<void> {
  await q.query(
    `insert into public.angler_choices (user_id, shared_reports, shared_since, privacy_version_seen, answered_at) values ($1, $2, case when $2 = 'yes' then $4::timestamptz end, $3, $4)
     on conflict (user_id) do update set shared_reports = excluded.shared_reports,
       shared_since = case when excluded.shared_reports = 'yes' then coalesce(case when public.angler_choices.shared_reports = 'yes' then public.angler_choices.shared_since end, excluded.shared_since) else public.angler_choices.shared_since end,
       privacy_version_seen = excluded.privacy_version_seen, answered_at = coalesce(public.angler_choices.answered_at, excluded.answered_at)`,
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
  shares as (delete from public.shared_catches where reporter_hash = (select ${REPORTER_HASH_SQL("share_key")} from public.angler_choices where user_id = $1) returning 1),
  trips as (delete from public.trips where user_id = $1 returning 1)`;

/** Delete my log: trips with their passes, probe readings, notes, recommendations given, the rule conflicts they raised and the catches shared from them. The account and its answers stay. */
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
