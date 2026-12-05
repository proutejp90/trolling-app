import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppBar } from "@/components/app-bar";
import { WeatherView } from "@/components/weather/weather-view";
import { activePorts } from "@/server/ports";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weather" };

// The Weather screen (docs/WEATHER-RADAR.md, 2), from the top bar's Weather icon and Full conditions.
export default async function WeatherPage() {
  const ports = (await activePorts()).map((p) => ({ name: p.name, slug: p.slug }));
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} active="weather" />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <Suspense><WeatherView ports={ports} /></Suspense>
      </main>
    </div>
  );
}
