import { NextResponse } from "next/server";
import { z } from "zod";
import { userFrom } from "@/server/auth";
import { catchReport } from "@/server/catches";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";

export const dynamic = "force-dynamic";

const input = z.object({ port: z.string().min(1).max(80), nearby: z.boolean() });

/**
 * A port's shared catches (docs/PORT-MAP-REPORTS.md, 5): totals only, behind the privacy floors. Patterns and speeds
 * come back only for a signed-in angler who shares; for everyone else they are null.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const parsed = input.safeParse({ port: q.get("port") ?? "", nearby: q.get("nearby") === "1" });
  if (!parsed.success) return NextResponse.json({ error: "Check the port and try again." }, { status: 400 });
  if (!hasDb()) return NextResponse.json({ error: "Catches aren't available right now." }, { status: 503 });
  try {
    const user = request.headers.has("authorization") ? await userFrom(request) : null;
    const report = await catchReport(db(), { ...parsed.data, userId: user?.id ?? null, now: currentTime() });
    return NextResponse.json({ ...report, signed_in: Boolean(user) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("unknown port")) return NextResponse.json({ error: "No such port." }, { status: 404 });
    console.error("catches failed", err);
    return NextResponse.json({ error: "Catches couldn't load. Try again." }, { status: 500 });
  }
}
