import { NextResponse } from "next/server";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { UnknownPortError } from "@/server/recommend";
import { summariesFor, summariesInput } from "@/server/summaries/make";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** The conditions brief and the reports digest for a port and day (docs/AI-SUMMARIES.md). Never an error the angler sees: the screens keep the readings. */
export async function POST(request: Request) {
  const parsed = summariesInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the port and date and try again." }, { status: 400 });
  try {
    const user = request.headers.has("authorization") ? await userFrom(request) : null;
    return NextResponse.json(await summariesFor(parsed.data, { db: hasDb() ? db() : null, now: currentTime(), user }));
  } catch (err) {
    if (err instanceof UnknownPortError) return NextResponse.json({ error: err.message }, { status: 404 });
    console.error("summaries failed", err);
    return NextResponse.json({ brief: null, digest: null });
  }
}
