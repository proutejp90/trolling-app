import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { UnknownWeatherPortError, weather } from "@/server/weather";

export const dynamic = "force-dynamic";

/** Today's weather for one port, from the cache (docs/WEATHER-RADAR.md, 2). `?port=` takes a name or a slug. */
export async function GET(request: Request) {
  const port = new URL(request.url).searchParams.get("port");
  if (!port) return NextResponse.json({ error: "Pick a port." }, { status: 400 });
  // Signed in or not, anyone gets the weather. A signed-in angler's own probe reading is read for them alone.
  const user = request.headers.has("authorization") ? await userFrom(request) : null;
  try {
    return NextResponse.json(await weather(port, { db: hasDb() ? db() : null, now: currentTime(), user }), user ? { headers: { "Cache-Control": "private, no-store" } } : undefined);
  } catch (err) {
    if (err instanceof UnknownWeatherPortError) return NextResponse.json({ error: "That port is not in the list." }, { status: 404 });
    console.error("weather failed", err);
    // The database being down must not take the screen down: the bundled port with no readings says so itself.
    try {
      return NextResponse.json(await weather(port, { db: null, now: currentTime() }));
    } catch {
      return NextResponse.json({ error: "Couldn't load the weather. Try again." }, { status: 500 });
    }
  }
}
