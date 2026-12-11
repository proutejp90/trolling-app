import { NotebookPen } from "lucide-react";
import type { Metadata } from "next";
import { AppBar } from "@/components/app-bar";
import { WeatherView } from "@/components/weather/weather-view";
import { portsAndLakes } from "@/server/ports";

// Built ahead and kept for five minutes, like Home (src/app/page.tsx): the port, side, date and window in the address
// are read on the phone by WeatherView.
export const revalidate = 300;
export const metadata: Metadata = { title: "Weather" };

// The Weather screen (docs/WEATHER-RADAR.md, 2): /weather?port=<slug>, with side, date and window when a way in asks.
export default async function WeatherPage() {
  const { ports, lakes } = await portsAndLakes();
  return (
    <div className="flex min-h-screen flex-col">
      <AppBar link={{ href: "/log", label: "Log", icon: NotebookPen }} current="weather" />
      <main className="app-main mx-auto flex w-full min-w-0 max-w-md flex-1 flex-col p-4">
        <WeatherView ports={ports} lakes={lakes} />
      </main>
    </div>
  );
}
