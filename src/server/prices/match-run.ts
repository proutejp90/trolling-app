/**
 * Matching against the database (docs/PRICES.md, B2). Two passes over `unmatched` listings and nothing else:
 *
 * - the exact sweep (no `call`): every listing matching has not looked at. What the exact rule settles is
 *   confirmed; the rest is marked 'exact' (the model may try it) or 'none' (the catalog has nothing like it);
 * - the model step (a `call`): listings marked 'exact', or answered under an older prompt version. One request
 *   a listing, a few at a time, until the time is up. An answer is kept only as match.ts reads it.
 *
 * A listing is written only while it is still `unmatched`, so the owner's work in the queue is never overwritten.
 * The model is shown a listing's words and the candidates. It is never shown a price and never writes a catalog row.
 */
import type { Queryable } from "../db";
import { candidatesFor, matchListing, pairKey, PRICE_MATCH_PROMPT_VERSION, type CatalogEntry, type ListingText, type MatchCall, type MatchOutcome } from "./match";
import type { Brand } from "./normalize";

export interface MatchRun {
  looked: number;
  confirmed_exact: number;
  confirmed_model: number;
  proposed: number;
  model_calls: number;
  model_failures: number;
}
export interface MatchOptions {
  /** One store, or every store that is not blocked. */
  storeId?: string;
  /** The model call, or null for the exact sweep. */
  call: MatchCall | null;
  budgetMs?: number;
  clock?: () => number;
  /** Model requests in flight at once. */
  concurrency?: number;
}
const SWEEP_CHUNK = 1_000;
const MAX_FAILURES = 3;
export const MATCH_BUDGET_MS = 18_000;
export const SWEEP_BUDGET_MS = 8_000;

/** The catalog as the matcher reads it: one entry a colour a size, and each maker with the wordings stores use for it. */
export async function loadCatalog(q: Queryable): Promise<{ catalog: CatalogEntry[]; brands: Brand[] }> {
  const rows = (await q.query(
    `select cw.id as colorway_id, ms.id as model_size_id, m.id as maker_id, m.name as brand, mo.name as model, mo.lure_type,
            coalesce(ms.size_label, '') as size_label, ms.length_in::float8 as length_in,
            greatest(1, (select count(*) from public.model_sizes s where s.model_id = mo.id and s.active))::int as sizes,
            cw.maker_color_name as finish, cw.store_aliases as aliases
     from public.colorways cw
     join public.models mo on mo.id = cw.model_id and mo.active and not mo.is_generic
     join public.makers m on m.id = mo.maker_id and m.active and not m.is_house_brand
     left join public.model_sizes ms on ms.model_id = mo.id and ms.active
     where cw.approved and mo.name not like '%(placeholder)%'
     order by m.name, mo.name, cw.maker_color_name, ms.size_label`)).rows as CatalogEntry[];
  const aliases = (await q.query("select maker_id, alias from public.brand_aliases order by alias")).rows as { maker_id: string; alias: string }[];
  const brands = new Map<string, Brand>();
  for (const r of rows) if (!brands.has(r.maker_id)) brands.set(r.maker_id, { id: r.maker_id, name: r.brand, aliases: aliases.filter((a) => a.maker_id === r.maker_id).map((a) => a.alias) });
  return { catalog: rows, brands: [...brands.values()] };
}

interface Row extends ListingText { id: string; store_name: string; rejected_pairs: string[] }
const COLUMNS = "l.id, l.vendor, l.product_title, l.variant_title, l.product_type, l.sku, l.rejected_pairs, s.name as store_name";

/** Writes one outcome, only while the listing is still unmatched. */
async function write(q: Queryable, id: string, o: MatchOutcome, version: string, now: Date): Promise<void> {
  if (o.status === "unmatched") {
    await q.query("update public.price_listings set match_tried_version = $2 where id = $1 and match_status = 'unmatched'", [id, o.why === "no_candidates" ? "none" : version]);
    return;
  }
  await q.query(
    `update public.price_listings set match_status = $2, colorway_id = $3, model_size_id = $4, match_confidence = $5, matched_by = $6, match_tried_version = $7, matched_at = $8
     where id = $1 and match_status = 'unmatched'`,
    [id, o.status, o.candidate.entry.colorway_id, o.candidate.entry.model_size_id, Math.round(o.confidence * 100) / 100, o.status === "confirmed" ? o.by : null, version, now]);
}

export async function matchListings(q: Queryable, now: Date, opts: MatchOptions): Promise<MatchRun> {
  const run: MatchRun = { looked: 0, confirmed_exact: 0, confirmed_model: 0, proposed: 0, model_calls: 0, model_failures: 0 };
  const clock = opts.clock ?? (() => Date.now()), started = clock();
  const budget = opts.budgetMs ?? (opts.call ? MATCH_BUDGET_MS : SWEEP_BUDGET_MS);
  const { catalog, brands } = await loadCatalog(q);
  const scope = "l.match_status = 'unmatched' and s.status <> 'blocked' and ($1::uuid is null or l.store_id = $1)";
  const candidates = (r: Row) => candidatesFor(r, r.store_name, brands, catalog, new Set(r.rejected_pairs));

  if (!opts.call) {
    for (;;) {
      const rows = (await q.query(
        `select ${COLUMNS} from public.price_listings l join public.price_stores s on s.id = l.store_id
         where ${scope} and l.match_tried_version is null order by l.first_seen_at, l.id limit ${SWEEP_CHUNK}`, [opts.storeId ?? null])).rows as Row[];
      if (!rows.length) break;
      const marks: { id: string; v: string }[] = [];
      for (const r of rows) {
        const o = await matchListing(r, candidates(r), null);
        run.looked++;
        if (o.status === "confirmed") { await write(q, r.id, o, "exact", now); run.confirmed_exact++; }
        else marks.push({ id: r.id, v: o.status === "unmatched" && o.why === "no_candidates" ? "none" : "exact" });
      }
      if (marks.length) await q.query(
        `update public.price_listings l set match_tried_version = x.v from jsonb_to_recordset($1::jsonb) as x(id uuid, v text)
         where l.id = x.id and l.match_status = 'unmatched'`, [JSON.stringify(marks)]);
      if (rows.length < SWEEP_CHUNK || clock() - started >= budget) break;
    }
    return run;
  }

  const call = opts.call, lanes = Math.max(1, opts.concurrency ?? 4);
  const rows = (await q.query(
    `select ${COLUMNS} from public.price_listings l join public.price_stores s on s.id = l.store_id
     where ${scope} and l.match_tried_version is not null and l.match_tried_version not in ('none', $2)
     order by l.first_seen_at, l.id limit 400`, [opts.storeId ?? null, PRICE_MATCH_PROMPT_VERSION])).rows as Row[];
  let next = 0;
  const lane = async () => {
    while (next < rows.length && run.model_failures < MAX_FAILURES && clock() - started < budget) {
      const r = rows[next++]!;
      let asked = false;
      const o = await matchListing(r, candidates(r), (input) => { asked = true; return call(input); });
      run.looked++;
      if (asked) run.model_calls++;
      // The model could not be reached: the listing keeps its place and is tried again on a later run.
      if (o.status === "unmatched" && o.why === "model_failed") { run.model_failures++; continue; }
      await write(q, r.id, o, PRICE_MATCH_PROMPT_VERSION, now);
      if (o.status === "confirmed") { if (o.by === "exact") run.confirmed_exact++; else run.confirmed_model++; }
      if (o.status === "proposed") run.proposed++;
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
  return run;
}
