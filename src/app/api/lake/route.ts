import { NextResponse } from "next/server";
import { isAdmin } from "@/server/admin";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { lakeChoice, lakeOverview, lakeSurface } from "@/server/lake";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * One lake's ports, north to south: each one's readings and its brief's headline, for the lake map and its list; the
 * lake's surface grid; and the lakes this visitor may switch between (docs/LAKES-WALLEYE-SPEC.md, 2). With no lake
 * named it is the lake of the port named (the angler's current port), else Lake Michigan. A lake in testing is shown
 * to an admin only.
 */
export async function GET(request: Request) {
  try {
    const q = hasDb() ? db() : null, now = currentTime();
    const params = new URL(request.url).searchParams, asked = params.get("lake"), port = params.get("port")?.slice(0, 80) ?? null;
    let admin = false;
    if (q && request.headers.has("authorization")) {
      try {
        const user = await userFrom(request);
        admin = Boolean(user && (await isAdmin(q, user.id)));
      } catch (err) { console.error("lake: admin check failed", err); }
    }
    const { lake, lakes, port_lake } = await lakeChoice(q, asked, { admin, port });
    // The water's surface temperature over the whole lake, when the lake model has sent a grid in the last day.
    const [overview, surface] = await Promise.all([lakeOverview({ db: q, now }, { lake: lake.id, admin }), lakeSurface(q, now, lake.id).catch(() => null)]);
    return NextResponse.json({ ...overview, surface, lake, lakes, port_lake }, { headers: admin ? { "Cache-Control": "private, no-store" } : undefined });
  } catch (err) {
    console.error("lake overview failed", err);
    return NextResponse.json({ ports: [], updated_at: null }, { status: 500 });
  }
}
