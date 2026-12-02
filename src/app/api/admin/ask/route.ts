import { NextResponse } from "next/server";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { askOverview } from "@/server/ask/admin";
import { db } from "@/server/db";
import { currentTime } from "@/server/fetcher";

export const dynamic = "force-dynamic";

/** The admin Ask tab's figures (docs/ASK-TERN.md, 7). Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  try { return NextResponse.json(await askOverview(db(), currentTime()), { headers: NO_STORE }); } catch (err) {
    console.error("admin ask failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}
