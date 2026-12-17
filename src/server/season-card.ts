/**
 * Home's season card (docs/SEASON-CARD.md), the database side. `rebuildSeasonCards` works every port's twelve cards
 * out from `charter_months` and replaces `charter_season`; it runs whenever the charter months are loaded (db:seed,
 * db:seed:charter). `seasonCard` is the request path: one row read.
 */
import type { CharterMonth } from "@/lib/charter";
import { SEASON_DEFAULTS, fullSeason, seasonCards, type FullSeason, type SeasonCard, type SeasonOptions } from "@/lib/season-card";
import type { Queryable } from "./db";

/** The card's window and floors, from the owner's thresholds, falling back to the spec's values. */
export async function seasonOptions(q: Queryable): Promise<SeasonOptions> {
  const t = (await q.query("select name, value from public.thresholds where name in ('charter_years', 'season_min_hours', 'season_min_years')")).rows as { name: string; value: unknown }[];
  const read = (name: string, fallback: number) => { const v = t.find((r) => r.name === name)?.value; return v === null || v === undefined ? fallback : Number(v); };
  return { years: read("charter_years", SEASON_DEFAULTS.years), minHours: read("season_min_hours", SEASON_DEFAULTS.minHours), minYears: read("season_min_years", SEASON_DEFAULTS.minYears) };
}

/** Replaces every stored card. Returns how many port-months were written. */
export async function rebuildSeasonCards(q: Queryable): Promise<number> {
  const o = await seasonOptions(q);
  const rows = (await q.query(
    `select c.port_id, p.name as port, c.year, c.month, c.angler_hours::float as hours, c.catch
       from public.charter_months c join public.ports p on p.id = c.port_id`)).rows as (CharterMonth & { port_id: string })[];
  const byPort = new Map<string, (CharterMonth & { port_id: string })[]>();
  for (const r of rows) byPort.set(r.port_id, [...(byPort.get(r.port_id) ?? []), r]);
  const out: { port_id: string; month: number; card: SeasonCard }[] = [];
  for (const [port_id, list] of byPort) {
    const cards = seasonCards(list, o);
    if (cards) for (const [month, card] of cards) out.push({ port_id, month, card });
  }
  await q.query("delete from public.charter_season");
  if (out.length) {
    await q.query(
      `insert into public.charter_season (port_id, month, card)
       select r.port_id, r.month, r.card from jsonb_to_recordset($1::jsonb) as r(port_id uuid, month int, card jsonb)`,
      [JSON.stringify(out)]);
  }
  return out.length;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One port's card for one month, by the port's id (or its name when Home has no id), or null: no card for a port with no data. */
export async function seasonCard(q: Queryable, port: string, month: number): Promise<SeasonCard | null> {
  const { rows } = await q.query(
    `select s.card from public.charter_season s join public.ports p on p.id = s.port_id
      where ${UUID.test(port) ? "p.id = $1::uuid" : "lower(p.name) = lower($1)"} and s.month = $2`, [port, month]);
  return (rows[0]?.card as SeasonCard | undefined) ?? null;
}

/** The whole charter season at one port, for the catches page, worked out on request from its charter months. */
export async function charterFull(q: Queryable, portId: string): Promise<FullSeason | null> {
  const rows = (await q.query(
    `select p.name as port, c.year, c.month, c.angler_hours::float as hours, c.catch
       from public.charter_months c join public.ports p on p.id = c.port_id where p.id = $1`, [portId])).rows as CharterMonth[];
  return fullSeason(rows, await seasonOptions(q));
}
