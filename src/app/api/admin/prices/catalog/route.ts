import { NextResponse } from "next/server";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";
import { searchCatalog } from "@/server/prices/admin";

export const dynamic = "force-dynamic";

/** Catalog lures by words, for the queue's Pick other (docs/PRICES.md, B3). Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 120);
  try {
    return NextResponse.json({ hits: await searchCatalog(db(), q) }, { headers: NO_STORE });
  } catch (err) {
    console.error("admin catalog search failed", err);
    return NextResponse.json({ error: "Couldn't search. Try again." }, { status: 500 });
  }
}
