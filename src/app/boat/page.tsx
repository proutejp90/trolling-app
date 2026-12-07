import { NotebookPen } from "lucide-react";
import { AppBar } from "@/components/app-bar";
import { MyBoatScreen } from "@/components/boat/my-boat";
import type { PortOption } from "@/lib/home";
import * as bundled from "@/lib/ruleset";
import { db, hasDb } from "@/server/db";
import { portListed } from "@/server/lakes";

export const dynamic = "force-dynamic";
export const metadata = { title: "My boat · Waypoint" };

async function load(): Promise<{ ports: PortOption[]; rodLimit: number }> {
  const fallback = { ports: bundled.ports.map((p) => ({ name: p.name, state: p.state, lat: p.lat, lon: p.lon, time_zone: "America/Detroit" })), rodLimit: 3 };
  if (!hasDb()) return fallback;
  try {
    const ports = (await db().query(`select name, state, lat, lon, time_zone from public.ports where ${portListed()} order by name`)).rows
      .map((r) => ({ name: r.name, state: r.state, lat: Number(r.lat), lon: Number(r.lon), time_zone: r.time_zone ?? "America/Detroit" }));
    const limit = Number((await db().query("select value from public.thresholds where name = 'rod_limit_per_angler'")).rows[0]?.value);
    return { ports, rodLimit: Number.isFinite(limit) && limit > 0 ? limit : 3 };
  } catch (err) {
    console.error("my boat: ports query failed; using the bundled list", err);
    return fallback;
  }
}

/** My boat (docs/SETUP-FLOW-SPEC.md): home port, rods, people fishing and preferred targets. */
export default async function BoatPage() {
  const { ports, rodLimit } = await load();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col px-3 pb-4 pt-3">
        <MyBoatScreen ports={ports} rodLimit={rodLimit} />
      </main>
    </div>
  );
}
