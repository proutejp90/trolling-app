/** A made-up maker, store and listings for the price matching tests. Everything it adds is removed by `clear`. */
import type pg from "pg";

export const MAKER = "Northpoint Lures", STORE = "Harbor Test Tackle", DOMAIN = "harbor-test-tackle.example";

export interface PriceFixture {
  store: string; maker: string;
  /** Colour ids by name, and size ids by label. */
  color: Record<string, string>; size: Record<string, string>;
  add: (l: { title: string; variant?: string | null; vendor?: string | null; status?: string; price?: number }) => Promise<string>;
  row: (id: string) => Promise<Record<string, unknown>>;
}

export async function clearPriceFixture(db: pg.Client): Promise<void> {
  await db.query("delete from public.price_stores where domain = $1", [DOMAIN]);
  await db.query("delete from public.colorways where model_id in (select mo.id from public.models mo join public.makers m on m.id = mo.maker_id where m.name = $1)", [MAKER]);
  await db.query("delete from public.models where maker_id in (select id from public.makers where name = $1)", [MAKER]);
  await db.query("delete from public.makers where name = $1", [MAKER]);
}

export async function priceFixture(db: pg.Client): Promise<PriceFixture> {
  await clearPriceFixture(db);
  const maker = (await db.query("insert into public.makers (name) values ($1) returning id", [MAKER])).rows[0].id as string;
  await db.query("insert into public.brand_aliases (alias, maker_id) values ('npoint', $1)", [maker]);
  const model = (await db.query("insert into public.models (maker_id, name, lure_type, attractor_kind) values ($1, 'Drift Doctor', 'attractor', 'flasher') returning id", [maker])).rows[0].id as string;
  const size: Record<string, string> = {}, color: Record<string, string> = {};
  for (const [label, inches] of [["8 in", 8], ["10 in", 10]] as const) size[label] = (await db.query("insert into public.model_sizes (model_id, size_label, length_in) values ($1, $2, $3) returning id", [model, label, inches])).rows[0].id;
  for (const name of ["Green Slice", "Blue Slice", "Glow Frog", "Chrome Killer", ...Array.from({ length: 24 }, (_, i) => `Harbor Shade ${i + 1}`)]) {
    color[name] = (await db.query("insert into public.colorways (model_id, maker_color_name) values ($1, $2) returning id", [model, name])).rows[0].id;
  }
  const store = (await db.query("insert into public.price_stores (name, domain, status) values ($1, $2, 'paused') returning id", [STORE, DOMAIN])).rows[0].id as string;
  let n = 0;
  return {
    store, maker, color, size,
    add: async (l) => (await db.query(
      `insert into public.price_listings (store_id, external_product_id, external_variant_id, url, vendor, product_title, variant_title, price, available, match_status, first_seen_at)
       values ($1, $2, $2, $3, $4, $5, $6, $7, true, $8, now() + ($9 || ' seconds')::interval) returning id`,
      [store, `v${++n}`, `https://${DOMAIN}/products/v${n}`, l.vendor === undefined ? MAKER : l.vendor, l.title, l.variant ?? null, l.price ?? 12.49, l.status ?? "unmatched", n])).rows[0].id,
    row: async (id) => (await db.query("select *, match_confidence::float8 as confidence from public.price_listings where id = $1", [id])).rows[0],
  };
}
