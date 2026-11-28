import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { listTrips } from "@/server/log/sync";

export const dynamic = "force-dynamic";

/** The signed-in angler's trips, newest first. */
export async function GET(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in to see your log." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "The log is not available right now." }, { status: 503 });
  try {
    return NextResponse.json({ trips: await listTrips(db(), user.id) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("trip list failed", err);
    return NextResponse.json({ error: "Couldn't load your trips. Try again." }, { status: 500 });
  }
}
