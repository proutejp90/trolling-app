import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { syncPrices } from "@/server/jobs/prices";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called by the host's scheduler. Protected by a shared secret so the public cannot make the app call a store. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  return NextResponse.json(await syncPrices(db(), currentTime()));
}
