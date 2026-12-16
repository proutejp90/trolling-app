import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { goTarget, recordClick } from "@/server/prices/shop";

export const dynamic = "force-dynamic";

/**
 * An offer row's link (docs/PRICES.md, C3): counts the click and sends the angler to the store. It goes only to the
 * URL stored on a confirmed listing whose host is its store's domain; anything else is a 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!hasDb()) return new NextResponse("Not found", { status: 404 });
  const url = await goTarget(db(), id).catch(() => null);
  if (!url) return new NextResponse("Not found", { status: 404 });
  const r = Number.parseInt(new URL(request.url).searchParams.get("r") ?? "", 10);
  // A click that can't be counted still goes to the store.
  await recordClick(db(), id, Number.isFinite(r) && r > 0 && r < 100 ? r : null).catch((err) => console.error("price click not counted", err));
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store", "Referrer-Policy": "origin" } });
}
