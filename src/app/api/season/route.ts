import { NextResponse } from "next/server";
import { z } from "zod";
import { db, hasDb } from "@/server/db";
import { seasonCard } from "@/server/season-card";

export const dynamic = "force-dynamic";

const input = z.object({ port: z.string().min(1).max(80), month: z.coerce.number().int().min(1).max(12) });

/**
 * Home's season card (docs/SEASON-CARD.md): one stored card, read from Postgres. `card: null` means the port has no
 * charter data, and Home shows nothing. The figures change only when the charter months are loaded again.
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const parsed = input.safeParse({ port: q.get("port") ?? "", month: q.get("month") ?? "" });
  if (!parsed.success) return NextResponse.json({ error: "Check the port and month." }, { status: 400 });
  if (!hasDb()) return NextResponse.json({ card: null });
  try {
    return NextResponse.json({ card: await seasonCard(db(), parsed.data.port, parsed.data.month) }, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (err) {
    console.error("season card failed", err);
    return NextResponse.json({ error: "Season card couldn't load." }, { status: 500 });
  }
}
