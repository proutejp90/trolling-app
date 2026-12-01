import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { UnknownPortError } from "@/server/recommend";
import { reportsFor, reportsInput } from "@/server/reports/screen-data";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** The reports screen for a port and day: the digest, the reports and the grouped app row. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const parsed = reportsInput.safeParse({ port: q.get("port") ?? "", date: q.get("date") ?? "", ...(q.get("target") ? { target: q.get("target") } : {}), nearby: q.get("nearby") === "1" });
  if (!parsed.success) return NextResponse.json({ error: "Check the port and date and try again." }, { status: 400 });
  try {
    const user = request.headers.has("authorization") ? await userFrom(request) : null;
    return NextResponse.json(await reportsFor(parsed.data, { db: hasDb() ? db() : null, now: currentTime(), user }));
  } catch (err) {
    if (err instanceof UnknownPortError) return NextResponse.json({ error: err.message }, { status: 404 });
    console.error("reports failed", err);
    return NextResponse.json({ error: "Reports couldn't load. Try again." }, { status: 500 });
  }
}
