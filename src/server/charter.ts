/**
 * Reads the DNR's charter months for a port (docs/CHARTER-MONTHS.md). The sums are made by `usualByMonth`;
 * the window and floors are thresholds the owner can change in admin.
 */
import { usualByMonth, type CharterMonth, type Usual } from "@/lib/charter";
import type { Queryable } from "./db";

export async function charterUsual(q: Queryable, port: { id?: string; name?: string }): Promise<Usual | null> {
  const t = (await q.query("select name, value from public.thresholds where name in ('charter_years', 'charter_min_hours', 'charter_min_years')")).rows;
  const read = (name: string, fallback: number) => { const v = t.find((r) => r.name === name)?.value; return v === null || v === undefined ? fallback : Number(v); };
  const rows = (await q.query(
    `select p.name as port, c.year, c.month, c.angler_hours::float as hours, c.catch
       from public.charter_months c join public.ports p on p.id = c.port_id
      where ${port.id ? "p.id = $1" : "lower(p.name) = lower($1)"}`, [port.id ?? port.name])).rows as CharterMonth[];
  return usualByMonth(rows, { years: read("charter_years", 10), minHours: read("charter_min_hours", 500), minYears: read("charter_min_years", 3) });
}
