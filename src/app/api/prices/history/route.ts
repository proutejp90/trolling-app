import { NextResponse } from "next/server";
import { currentTime } from "@/server/fetcher";
import { db, hasDb } from "@/server/db";
import { historyFor } from "@/server/prices/offers-data";

export const dynamic = "force-dynamic";

/** One lure's lowest in-stock price on each of the last 365 days (docs/PRICES.md, C6): `?lure=<colour id>:<size id>`. */
export async function GET(request: Request) {
  const key = (new URL(request.url).searchParams.get("lure") ?? "").slice(0, 80);
  const now = currentTime();
  if (!key || !hasDb()) return NextResponse.json({ today: now.toISOString().slice(0, 10), days: [] });
  try {
    return NextResponse.json({ today: now.toISOString().slice(0, 10), days: await historyFor(db(), key, now) }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (err) {
    console.error("prices/history failed", err);
    return NextResponse.json({ error: "Couldn't load the price history." }, { status: 500 });
  }
}
