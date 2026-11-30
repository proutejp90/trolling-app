import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { rebuildCombined } from "@/server/jobs/combined";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Called by the host's scheduler each night: rebuilds every combined figure from scratch. Same shared secret as the other jobs. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  try { return NextResponse.json(await rebuildCombined(db(), currentTime())); } catch (err) {
    console.error("combined figures rebuild failed", err);
    return NextResponse.json({ error: "The rebuild failed. Yesterday's figures stand." }, { status: 500 });
  }
}
