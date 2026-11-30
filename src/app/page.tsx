import { NotebookPen } from "lucide-react";
import { AppBar } from "@/components/app-bar";
import { Quiz } from "@/components/quiz/quiz";
import type { PortOption } from "@/lib/home";
import * as bundled from "@/lib/ruleset";
import { db, hasDb } from "@/server/db";

export const dynamic = "force-dynamic";

async function portList(): Promise<PortOption[]> {
  if (hasDb()) {
    try {
      const { rows } = await db().query("select name, state, lat, lon, time_zone from public.ports where active order by lat");
      return rows.map((r) => ({ name: r.name, state: r.state, lat: Number(r.lat), lon: Number(r.lon), time_zone: r.time_zone ?? "America/Detroit" }));
    } catch (err) {
      console.error("ports query failed; using the bundled list", err);
    }
  }
  return bundled.ports.map((p) => ({ name: p.name, state: p.state, lat: p.lat, lon: p.lon, time_zone: "America/Detroit" }));
}

// Home, Quick questions, Recommendation and Conditions. The questions shown are
// only the ones the cached buoy and forecast data could not answer.
export default async function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar title="Conditions recommender" link={{ href: "/log", label: "Log", icon: NotebookPen }} />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <Quiz ports={await portList()} />
      </main>
    </div>
  );
}
