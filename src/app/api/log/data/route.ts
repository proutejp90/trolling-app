import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { loadLogData, minPersonalPasses } from "@/server/log/data";

export const dynamic = "force-dynamic";

/** Everything the signed-in angler has logged, for history, stats and My data. */
export async function GET(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in to see your log." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "The log is not available right now." }, { status: 503 });
  try {
    const [data, min_personal_passes] = await Promise.all([loadLogData(db(), user.id), minPersonalPasses(db())]);
    return NextResponse.json({ ...data, min_personal_passes }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("log data read failed", err);
    return NextResponse.json({ error: "Couldn't load your log. Try again." }, { status: 500 });
  }
}
