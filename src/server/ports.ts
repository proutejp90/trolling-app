/** The active ports, for pages that are addressed by a port's slug (docs/PORT-MAP-REPORTS.md). */
import { portSlug } from "@/lib/lake-map";
import * as bundled from "@/lib/ruleset";
import { db, hasDb } from "./db";

export interface PortInfo { name: string; state: string; lat: number; lon: number; time_zone: string; slug: string }

export async function activePorts(): Promise<PortInfo[]> {
  if (hasDb()) {
    try {
      const { rows } = await db().query("select name, state, lat, lon, coalesce(time_zone, 'America/Detroit') as time_zone from public.ports where active order by lat desc");
      return rows.map((r) => ({ name: r.name, state: r.state, lat: Number(r.lat), lon: Number(r.lon), time_zone: r.time_zone, slug: portSlug(r.name) }));
    } catch (err) {
      console.error("ports query failed; using the bundled list", err);
    }
  }
  return bundled.ports.map((p) => ({ name: p.name, state: p.state, lat: p.lat, lon: p.lon, time_zone: "America/Detroit", slug: portSlug(p.name) }));
}

export async function portBySlug(slug: string): Promise<PortInfo | null> {
  return (await activePorts()).find((p) => p.slug === slug) ?? null;
}
