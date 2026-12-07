/** The active ports, for pages that are addressed by a port's slug (docs/PORT-MAP-REPORTS.md), and the lakes they are on (docs/LAKES-WALLEYE-SPEC.md, 2). */
import { portSlug } from "@/lib/lake-map";
import type { PickerLake } from "@/lib/port-picker";
import * as bundled from "@/lib/ruleset";
import { db, hasDb } from "./db";

export interface PortInfo { name: string; state: string; lat: number; lon: number; time_zone: string; slug: string; lake: string; basin: string | null; target_species: string[]; sort_north_south: number | null }

const SALMON = ["chinook", "brown_trout", "lake_trout"];
const bundledPorts = (): PortInfo[] => bundled.ports.map((p) => ({ name: p.name, state: p.state, lat: p.lat, lon: p.lon, time_zone: "America/Detroit", slug: portSlug(p.name), lake: "michigan", basin: null, target_species: SALMON, sort_north_south: null }));

/**
 * The ports an angler is offered and the lakes they are on. A lake in testing (`admin_only`) and its ports are listed
 * for an admin only; a lake that is off is listed for nobody.
 */
export async function portsAndLakes(opts: { admin?: boolean } = {}): Promise<{ ports: PortInfo[]; lakes: PickerLake[] }> {
  if (hasDb()) {
    try {
      const admin = Boolean(opts.admin);
      const [ports, lakes] = await Promise.all([
        db().query(
          `select p.name, p.state, p.lat, p.lon, coalesce(p.time_zone, 'America/Detroit') as time_zone, p.lake, p.basin, p.target_species, p.sort_north_south
           from public.ports p join public.lakes l on l.id = p.lake
           where p.active and l.active and (not l.admin_only or $1) order by p.lat desc`, [admin]),
        db().query("select id, name from public.lakes where active and (not admin_only or $1) order by sort", [admin]),
      ]);
      return {
        ports: ports.rows.map((r) => ({ name: r.name, state: r.state, lat: Number(r.lat), lon: Number(r.lon), time_zone: r.time_zone, slug: portSlug(r.name), lake: r.lake, basin: r.basin ?? null, target_species: r.target_species ?? SALMON, sort_north_south: r.sort_north_south === null ? null : Number(r.sort_north_south) })),
        lakes: lakes.rows.map((r) => ({ id: r.id as string, name: r.name as string })),
      };
    } catch (err) {
      console.error("ports query failed; using the bundled list", err);
    }
  }
  return { ports: bundledPorts(), lakes: [{ id: "michigan", name: "Lake Michigan" }] };
}

export async function activePorts(): Promise<PortInfo[]> {
  return (await portsAndLakes()).ports;
}

/** A port's own pages open by address for a lake in testing too: such a port is not listed, and its address is not secret. */
export async function portBySlug(slug: string): Promise<PortInfo | null> {
  return (await portsAndLakes({ admin: true })).ports.find((p) => p.slug === slug) ?? null;
}
