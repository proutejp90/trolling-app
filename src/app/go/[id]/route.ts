import { NextResponse } from "next/server";
import { currentTime } from "@/server/fetcher";
import { db, hasDb } from "@/server/db";
import { goTarget } from "@/server/prices/offers-data";

export const dynamic = "force-dynamic";

const GONE = () => new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });

/**
 * The outbound link of every offer (docs/PRICES.md, C3). It counts the tap and sends the angler to the store's own
 * page for the listing: only a confirmed listing, only https, only on its store's domain. Anything else is a 404.
 * This is the one place an affiliate parameter would ever be added; none is today.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!hasDb()) return GONE();
  const r = Number(new URL(request.url).searchParams.get("r"));
  const rank = Number.isInteger(r) && r >= 1 && r <= 100 ? r : null;
  try {
    const to = await goTarget(db(), id, rank, currentTime());
    if (!to) return GONE();
    return new NextResponse(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" } });
  } catch (err) {
    console.error("go failed", err);
    return GONE();
  }
}
