import { NextResponse } from "next/server";
import { callPriceMatch, priceMatchOn } from "@/server/agent/client";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { matchListings } from "@/server/prices/match-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The matching job (docs/PRICES.md, B2), called by the host's scheduler. It reads no store: it ties listings the
 * sync job already kept to the catalog. First the exact rule over anything not yet looked at, then, once PRICE_MATCH_MODEL=on, the model for
 * a few of the rest. Protected by the shared secret, because the model costs money.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  const now = currentTime();
  const exact = await matchListings(db(), now, { call: null });
  const model = priceMatchOn() ? await matchListings(db(), now, { call: callPriceMatch }) : null;
  return NextResponse.json({ exact, model });
}
