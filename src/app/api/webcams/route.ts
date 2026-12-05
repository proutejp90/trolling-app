import { NextResponse } from "next/server";
import { cardEntries } from "@/lib/webcams";
import { db, hasDb } from "@/server/db";
import { webcamsFor } from "@/server/webcams";

export const dynamic = "force-dynamic";

/** A port's cameras for "Look at the lake" (docs/PORT-CAMERAS.md), already in the card's order. */
export async function GET(request: Request) {
  const port = new URL(request.url).searchParams.get("port")?.trim();
  if (!port) return NextResponse.json({ error: "Name a port." }, { status: 400 });
  if (!hasDb()) return NextResponse.json({ cameras: [] });
  try {
    return NextResponse.json({ cameras: cardEntries(await webcamsFor(db(), port)) }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (err) {
    console.error("webcams failed", err);
    return NextResponse.json({ error: "Couldn't load the cameras." }, { status: 500 });
  }
}
