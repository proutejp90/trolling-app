import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { lakeOverview, lakeSurface } from "@/server/lake";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Every port, north to south: its readings and its brief's headline, for the lake map and its list; and the surface grid. */
export async function GET() {
  try {
    const q = hasDb() ? db() : null, now = currentTime();
    // The water's surface temperature over the whole lake, when the lake model has sent a grid in the last day.
    const [overview, surface] = await Promise.all([lakeOverview({ db: q, now }), lakeSurface(q, now).catch(() => null)]);
    return NextResponse.json({ ...overview, surface });
  } catch (err) {
    console.error("lake overview failed", err);
    return NextResponse.json({ ports: [], updated_at: null }, { status: 500 });
  }
}
