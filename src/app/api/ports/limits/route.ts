import { NextResponse } from "next/server";
import { currentTime } from "@/server/fetcher";
import { db, hasDb } from "@/server/db";
import { NO_LIMITS, portLimits } from "@/server/limits";

export const dynamic = "force-dynamic";

/** A port's agency link, its lake's seasonal notices and its border reminder (docs/LAKES-WALLEYE-SPEC.md, 8 and 9). */
export async function GET(request: Request) {
  const port = new URL(request.url).searchParams.get("port")?.slice(0, 80) ?? "";
  if (!port || !hasDb()) return NextResponse.json(NO_LIMITS);
  try {
    return NextResponse.json(await portLimits(db(), port, currentTime()), { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (err) {
    console.error("ports/limits failed", err);
    return NextResponse.json(NO_LIMITS);
  }
}
