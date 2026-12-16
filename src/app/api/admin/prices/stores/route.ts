import { NextResponse } from "next/server";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { syncPrices } from "@/server/jobs/prices";
import { saveStore, stores, type StoreSave } from "@/server/prices/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The stores the price job reads (docs/PRICES.md, B4). Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  try {
    return NextResponse.json({ stores: await stores(db()), now: currentTime().toISOString() }, { headers: NO_STORE });
  } catch (err) {
    console.error("admin stores failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}

/**
 * Changes one store's details, or with `sync` reads a little of that store now. Owner only. Sync now is the one
 * place outside the scheduled job that calls a store: the owner asks, for a store that is active, and it runs the
 * same job with the same robot name, robots.txt check and pace.
 */
export async function POST(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  let body: StoreSave & { sync?: boolean };
  try { body = (await request.json()) as StoreSave & { sync?: boolean }; } catch { return NextResponse.json({ problems: ["That wasn't a store."] }, { status: 400 }); }
  if (!body || typeof body !== "object" || typeof body.id !== "string") return NextResponse.json({ problems: ["That wasn't a store."] }, { status: 400 });
  try {
    if (body.sync === true) {
      const run = await syncPrices(db(), currentTime(), { storeId: body.id });
      if (!run.store) return NextResponse.json({ problems: ["Only an active store can be synced. Resume it first."] }, { status: 400 });
      return NextResponse.json({ run, stores: await stores(db()) }, { headers: NO_STORE });
    }
    const out = await saveStore(db(), body);
    return NextResponse.json(out, { status: "problems" in out ? 400 : 200, headers: NO_STORE });
  } catch (err) {
    console.error("admin store save failed", err);
    return NextResponse.json({ problems: ["Couldn't save. Try again."] }, { status: 500 });
  }
}
