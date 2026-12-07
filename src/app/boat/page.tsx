import { NotebookPen } from "lucide-react";
import { AppBar } from "@/components/app-bar";
import { MyBoatScreen } from "@/components/boat/my-boat";
import type { PortOption } from "@/lib/home";
import type { PickerLake } from "@/lib/port-picker";
import * as bundled from "@/lib/ruleset";
import { db, hasDb } from "@/server/db";
import { portListed } from "@/server/lakes";

export const dynamic = "force-dynamic";
export const metadata = { title: "My boat · Waypoint" };

async function load(): Promise<{ ports: PortOption[]; lakes: PickerLake[]; rodLimit: number }> {
  const fallback = { ports: bundled.ports.map((p) => ({ name: p.name, state: p.state, lat: p.lat, lon: p.lon, time_zone: "America/Detroit" })), lakes: [{ id: "michigan", name: "Lake Michigan" }], rodLimit: 3 };
  if (!hasDb()) return fallback;
  try {
    const ports = (await db().query(`select name, state, lat, lon, time_zone, lake, target_species from public.ports where ${portListed()} order by name`)).rows
      .map((r) => ({ name: r.name, state: r.state, lat: Number(r.lat), lon: Number(r.lon), time_zone: r.time_zone ?? "America/Detroit", lake: r.lake, target_species: r.target_species ?? undefined }));
    const lakes = (await db().query("select id, name from public.lakes where active and not admin_only order by sort")).rows.map((r) => ({ id: r.id as string, name: r.name as string }));
    const limit = Number((await db().query("select value from public.thresholds where name = 'rod_limit_per_angler'")).rows[0]?.value);
    return { ports, lakes, rodLimit: Number.isFinite(limit) && limit > 0 ? limit : 3 };
  } catch (err) {
    console.error("my boat: ports query failed; using the bundled list", err);
    return fallback;
  }
}

/** My boat (docs/SETUP-FLOW-SPEC.md): home port, rods, people fishing and preferred targets. */
export default async function BoatPage() {
  const { ports, lakes, rodLimit } = await load();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col px-3 pb-4 pt-3">
        <MyBoatScreen ports={ports} lakes={lakes} rodLimit={rodLimit} />
      </main>
    </div>
  );
}
