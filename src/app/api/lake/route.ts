import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { lakeOverview } from "@/server/lake";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Every port, north to south: its readings and its brief's headline, for the lake map and its list. */
export async function GET() {
  try {
    return NextResponse.json(await lakeOverview({ db: hasDb() ? db() : null, now: currentTime() }));
  } catch (err) {
    console.error("lake overview failed", err);
    return NextResponse.json({ ports: [], updated_at: null }, { status: 500 });
  }
}
