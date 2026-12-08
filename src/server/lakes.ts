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

/**
 * SQL conditions for a ports row (pass the table's alias, with its dot, when the query has one).
 * `portListed`: the port is offered to everyone, so its lake is on and out of testing. Public lists use it.
 * `portWorked`: the jobs fetch for it, so its lake is on, in testing or not. A lake that is off costs no requests.
 */
export const portListed = (alias = "") => `${alias}active and ${alias}lake in (select id from public.lakes where active and not admin_only)`;
export const portWorked = (alias = "") => `${alias}active and ${alias}lake in (select id from public.lakes where active)`;
/** The same for a stations row: the jobs read a station only when its lake is on. */
export const stationWorked = (alias = "") => `${alias}lake in (select id from public.lakes where active)`;

/**
 * The lake a point is on, among the lakes given: the smallest box that holds it, because Lake St. Clair's box
 * sits inside Lake Erie's. Null when none does.
 */
export function lakeAt(lakes: Pick<Lake, "id" | "lat_min" | "lat_max" | "lon_min" | "lon_max">[], lat: number, lon: number): string | null {
  const area = (l: (typeof lakes)[number]) => (l.lat_max - l.lat_min) * (l.lon_max - l.lon_min);
  return lakes.filter((l) => lat > l.lat_min && lat < l.lat_max && lon > l.lon_min && lon < l.lon_max).sort((a, b) => area(a) - area(b))[0]?.id ?? null;
}

/** Off: nobody sees it and the jobs fetch nothing for it. Testing: admins only. On: everyone. */
export type LakeState = "off" | "testing" | "on";
export const LAKE_STATES: readonly LakeState[] = ["off", "testing", "on"];
export const lakeState = (l: Pick<Lake, "active" | "admin_only">): LakeState => (!l.active ? "off" : l.admin_only ? "testing" : "on");
export interface AdminLake { id: string; name: string; state: LakeState; ports: number }

/** Every lake with its switch and how many ports it has, for the admin Lakes tab. */
export async function adminLakes(q: Queryable): Promise<AdminLake[]> {
  const counts = new Map((await q.query("select lake, count(*)::int as n from public.ports where active group by lake")).rows.map((r) => [r.lake as string, Number(r.n)]));
  return (await readLakes(q)).map((l) => ({ id: l.id, name: l.name, state: lakeState(l), ports: counts.get(l.id) ?? 0 }));
}

/**
 * Sets a lake's switch (docs/LAKES-WALLEYE-SPEC.md, 1: "Each lake turns on with its own flag in admin"). Lake Michigan
 * stays on, and a lake with no ports cannot be shown. Nothing else is checked: whether a lake's reports and rules are
 * ready is the owner's call.
 */
export async function setLakeState(q: Queryable, id: unknown, state: unknown): Promise<{ lake: AdminLake } | { problems: string[] }> {
  if (typeof id !== "string" || typeof state !== "string" || !(LAKE_STATES as readonly string[]).includes(state)) return { problems: ["That wasn't a lake and a setting."] };
  const lake = (await adminLakes(q)).find((l) => l.id === id);
  if (!lake) return { problems: ["There is no such lake."] };
  if (lake.id === "michigan" && state !== "on") return { problems: ["Lake Michigan stays on."] };
  if (state !== "off" && lake.ports === 0) return { problems: [`${lake.name} has no ports yet, so there is nothing to show.`] };
  await q.query("update public.lakes set active = $2, admin_only = $3 where id = $1", [id, state !== "off", state === "testing"]);
  return { lake: { ...lake, state: state as LakeState } };
}
