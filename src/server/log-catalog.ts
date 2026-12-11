/**
 * Ports, lures and finishes for the log's pickers. The salmon and trout lists are what they always were. When the
 * requester is offered a walleye port (docs/LAKES-WALLEYE-SPEC.md, 1 and 2: its lake is on, or in testing for an
 * admin), the ports gain those ports and a `walleye` part names them and carries the walleye lures. A trip at one of
 * those ports is a walleye trip.
 */
import type { Queryable } from "./db";
import { CATALOG_COLORWAYS_SQL, CATALOG_LURES_SQL, catalogLuresSql, lureName } from "./ruleset";

export interface CatalogLure { id: string; lure_type: string; name: string; maker: string; model: string; size: string; finishes: { id: string; name: string; look: { base_color: string | null; secondary_color: string | null; marking: string | null; finish_types: string[] } }[] }
export interface LogCatalog { ports: string[]; lures: CatalogLure[]; walleye?: { ports: string[]; lures: CatalogLure[] } }

/* eslint-disable @typescript-eslint/no-explicit-any */
const shape = (lures: any[], finishes: any[]): CatalogLure[] =>
  lures.filter((l) => l.active).sort((a, b) => a.lure_type.localeCompare(b.lure_type) || Number(b.size_in ?? 0) - Number(a.size_in ?? 0) || lureName(a).localeCompare(lureName(b))).map((l) => ({
    id: l.id, lure_type: l.lure_type, name: lureName(l), maker: l.maker, model: l.model, size: l.size_label,
    // Every colorway can be logged, whether or not its base color is known. Discontinued ones stay: an angler may still own one.
    finishes: finishes.filter((f) => f.model_id === l.model_id).map((f) => ({ id: f.id, name: f.name, look: { base_color: f.base_color ?? null, secondary_color: f.secondary_color ?? null, marking: f.marking ?? null, finish_types: f.finish_types ?? [] } })).sort((a, b) => a.name.localeCompare(b.name)),
  }));
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function logCatalog(q: Queryable, opts: { admin?: boolean } = {}): Promise<LogCatalog> {
  const [ports, lures, finishes] = await Promise.all([
    q.query(
      `select p.name, ('walleye' = any(coalesce(p.target_species, '{}'))) as walleye from public.ports p join public.lakes l on l.id = p.lake
       where p.active and l.active and (not l.admin_only or $1) order by p.lat`, [Boolean(opts.admin)]),
    q.query(CATALOG_LURES_SQL),
    q.query(CATALOG_COLORWAYS_SQL),
  ]);
  const walleyePorts = ports.rows.filter((p) => p.walleye).map((p) => p.name as string);
  const base: LogCatalog = { ports: ports.rows.map((p) => p.name as string), lures: shape(lures.rows, finishes.rows) };
  if (!walleyePorts.length) return base;
  const walleyeLures = await q.query(catalogLuresSql("walleye"));
  return { ...base, walleye: { ports: walleyePorts, lures: shape(walleyeLures.rows, finishes.rows) } };
}
