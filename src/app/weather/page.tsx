import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { WeatherView } from "@/components/weather/weather-view";
import { activePorts } from "@/server/ports";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weather" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

// The Weather screen (docs/WEATHER-RADAR.md, 2): /weather?port=<slug>, with side, date and window when a way in asks.
export default async function WeatherPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const ports = await activePorts();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} current="weather" />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <WeatherView ports={ports} asked={{ port: one(q.port), side: one(q.side), date: one(q.date), window: one(q.window) }} />
      </main>
    </div>
  );
}
