import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";

export const dynamic = "force-dynamic";

/** Ports, lures and finishes for the log's pickers. Public, and kept on the phone so logging works with no signal. */
export async function GET() {
  if (!hasDb()) return NextResponse.json({ error: "The catalog is not available right now." }, { status: 503 });
  try {
    const q = db();
    const [ports, lures, finishes] = await Promise.all([
      q.query("select name from public.ports where active order by lat"),
      q.query("select id, lure_type, name from public.lures where active order by lure_type, size_in desc nulls last, name"),
      q.query("select f.id, f.lure_id, f.name from public.lure_finishes f join public.lures l on l.id = f.lure_id where f.active and l.active order by f.name"),
    ]);
    return NextResponse.json({
      ports: ports.rows.map((p) => p.name as string),
      lures: lures.rows.map((l) => ({ id: l.id, lure_type: l.lure_type, name: l.name, finishes: finishes.rows.filter((f) => f.lure_id === l.id).map((f) => ({ id: f.id, name: f.name })) })),
    }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (err) {
    console.error("catalog read failed", err);
    return NextResponse.json({ error: "Couldn't load the catalog. Try again." }, { status: 500 });
  }
}
