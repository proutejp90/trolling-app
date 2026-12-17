/**
 * Loads only the DNR's charter months (docs/CHARTER-MONTHS.md), their thresholds and Home's season cards made from
 * them (docs/SEASON-CARD.md), for a database that
 * already has its ports: the Seed charter workflow runs it against production. Usage: tsx scripts/seed-charter.mts
 * Every charter row is replaced; thresholds already there keep the owner's values.
 */
import pg from "pg";
import charterMonths from "../seed/charter/charter-months.json";
import { thresholds } from "../seed/thresholds";
import { rebuildSeasonCards } from "../src/server/season-card";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("begin");
  for (const t of thresholds.filter((x) => x.name.startsWith("charter_") || x.name.startsWith("season_"))) {
    await db.query(
      "insert into public.thresholds (name, value, unit, is_owner_estimate, note) values ($1, $2, $3, $4, $5) on conflict (name) do nothing",
      [t.name, JSON.stringify(t.value), t.unit, t.is_owner_estimate, t.note],
    );
  }
  await db.query("delete from public.charter_months");
  const { rowCount } = await db.query(
    `insert into public.charter_months (port_id, year, month, angler_hours, catch)
     select p.id, r.year, r.month, r.hours, r.catch
       from jsonb_to_recordset($1::jsonb) as r(port text, year int, month int, hours numeric, catch jsonb)
       join public.ports p on p.name = r.port and p.state = 'MI'`,
    [JSON.stringify(charterMonths)],
  );
  if (rowCount !== charterMonths.length) throw new Error(`loaded ${rowCount} of ${charterMonths.length} charter months: a port is missing`);
  console.log(`season cards: ${await rebuildSeasonCards(db)}`);
  await db.query("commit");
  const { rows } = await db.query("select p.name, count(*)::int as months, min(c.year) as first, max(c.year) as last from public.charter_months c join public.ports p on p.id = c.port_id group by 1 order by 1");
  console.table(rows);
} catch (e) {
  await db.query("rollback");
  throw e;
} finally {
  await db.end();
}
