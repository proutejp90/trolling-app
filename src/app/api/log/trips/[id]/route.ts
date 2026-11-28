import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { getTrip } from "@/server/log/sync";

export const dynamic = "force-dynamic";

/** One of the signed-in angler's trips with its passes. Another angler's trip answers as if it did not exist. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in to see your log." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "The log is not available right now." }, { status: 503 });
  try {
    const trip = await getTrip(db(), user.id, (await params).id);
    if (!trip) return NextResponse.json({ error: "No trip with that id." }, { status: 404 });
    return NextResponse.json({ trip }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("trip read failed", err);
    return NextResponse.json({ error: "Couldn't load that trip. Try again." }, { status: 500 });
  }
}
