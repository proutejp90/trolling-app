import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { offersFor } from "@/server/prices/offers-data";

export const dynamic = "force-dynamic";

/**
 * The offers for the lures asked about (docs/PRICES.md, C1): `?lures=<colour id>:<size id>,...`. It reads the price
 * tables only; no store is called. A lure with no confirmed listing is left out of the answer.
 */
export async function GET(request: Request) {
  const keys = (new URL(request.url).searchParams.get("lures") ?? "").slice(0, 4000).split(",").filter(Boolean);
  if (!keys.length || !hasDb()) return NextResponse.json({ lures: {} });
  try {
    return NextResponse.json({ lures: await offersFor(db(), keys) }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (err) {
    console.error("prices/offers failed", err);
    return NextResponse.json({ error: "Couldn't load prices." }, { status: 500 });
  }
}
