import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { loadLogData, loadPersonalResults, loadProgress, logThresholds } from "@/server/log/data";
import { currentTime } from "@/server/fetcher";

export const dynamic = "force-dynamic";

/** Everything the signed-in angler has logged, for history, stats and My data. */
export async function GET(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in to see your log." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "The log is not available right now." }, { status: 503 });
  try {
    const limits = await logThresholds(db());
    const [data, personal, progress] = await Promise.all([loadLogData(db(), user.id), loadPersonalResults(db(), user.id), loadProgress(db(), user.id, currentTime(), limits.neighbor_miles)]);
    return NextResponse.json({ ...data, personal, progress, min_personal_passes: limits.min_personal_passes, min_option_passes: limits.min_option_passes }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("log data read failed", err);
    return NextResponse.json({ error: "Couldn't load your log. Try again." }, { status: 500 });
  }
}
