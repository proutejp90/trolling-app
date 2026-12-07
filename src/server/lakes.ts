/**
 * The lakes the app covers (docs/LAKES-WALLEYE-SPEC.md, section 2). A lake's bounds are shared by the map and the
 * lake model job. A lake shows when it is active; one in testing (active and admin_only) shows to admins alone.
 */
import type { Queryable } from "./db";

export type ModelSource = "lmhofs" | "leofs" | "hecwfs";
export interface Lake {
  id: string; name: string; active: boolean; admin_only: boolean; sort: number;
  lat_min: number; lat_max: number; lon_min: number; lon_max: number; model_source: ModelSource | null;
}

/** Every lake, in the order the tabs show them. */
export async function readLakes(q: Queryable): Promise<Lake[]> {
  const { rows } = await q.query("select id, name, active, admin_only, sort, lat_min, lat_max, lon_min, lon_max, model_source from public.lakes order by sort, id");
  return rows.map((r) => ({
    id: r.id as string, name: r.name as string, active: Boolean(r.active), admin_only: Boolean(r.admin_only), sort: Number(r.sort),
    lat_min: Number(r.lat_min), lat_max: Number(r.lat_max), lon_min: Number(r.lon_min), lon_max: Number(r.lon_max), model_source: (r.model_source as ModelSource | null) ?? null,
  }));
}

/** The lakes this visitor may see. */
export async function activeLakes(q: Queryable, who: { admin?: boolean } = {}): Promise<Lake[]> {
  return (await readLakes(q)).filter((l) => l.active && (who.admin || !l.admin_only));
}
