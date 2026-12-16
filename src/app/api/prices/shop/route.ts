import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { parseShopItems, shopItems } from "@/server/prices/shop";

export const dynamic = "force-dynamic";

/** Shop this setup's lures and their offers (docs/PRICES.md, C2). Reads Postgres only. */
export async function GET(request: Request) {
  const items = parseShopItems(new URL(request.url).searchParams.get("i"));
  if (!items.length) return NextResponse.json({ error: "Which lures?" }, { status: 400 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  try {
    const q = db();
    const limit = await q.query<{ value: unknown }>("select value from public.thresholds where name = 'show_unverified_photos'").catch(() => ({ rows: [] as { value: unknown }[] }));
    const show = Number(limit.rows[0]?.value ?? 1) !== 0;
    return NextResponse.json({ items: await shopItems(q, items, currentTime(), { showUnverifiedPhotos: show }) }, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (err) {
    console.error("shop prices failed", err);
    return NextResponse.json({ error: "Couldn't load prices." }, { status: 500 });
  }
}
