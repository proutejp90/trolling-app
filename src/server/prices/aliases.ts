/** Seeds the wordings stores use for a maker (seed/brand-aliases.ts) for every maker the catalog holds. Safe to run again. */
import { BRAND_ALIASES } from "../../../seed/brand-aliases";
import type { Queryable } from "../db";

export async function seedBrandAliases(q: Queryable): Promise<number> {
  const rows = Object.entries(BRAND_ALIASES).flatMap(([maker, aliases]) => aliases.map((alias) => ({ maker, alias: alias.toLowerCase() })));
  const res = await q.query(
    `insert into public.brand_aliases (alias, maker_id)
     select x.alias, m.id from jsonb_to_recordset($1::jsonb) as x(maker text, alias text) join public.makers m on m.name = x.maker
     on conflict (alias) do nothing`, [JSON.stringify(rows)]);
  return res.rowCount ?? 0;
}
