import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { storeLakeOverviews } from "@/server/lake";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Called by the host's scheduler a few minutes after each refresh: stores the lake map's ports, a row a lake. Same shared secret as the refresh. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  return NextResponse.json(await storeLakeOverviews({ db: db(), now: currentTime() }));
}
