import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { portListed } from "@/server/lakes";
import { CATALOG_COLORWAYS_SQL, CATALOG_LURES_SQL, lureName } from "@/server/ruleset";

export const dynamic = "force-dynamic";

/** Ports, lures and finishes for the log's pickers. Public, and kept on the phone so logging works with no signal. */
export async function GET() {
  if (!hasDb()) return NextResponse.json({ error: "The catalog is not available right now." }, { status: 503 });
  try {
    const q = db();
    const [ports, lures, finishes] = await Promise.all([
      q.query(`select name from public.ports where ${portListed()} order by lat`),
      q.query(CATALOG_LURES_SQL),
      q.query(CATALOG_COLORWAYS_SQL),
    ]);
    // Every colorway can be logged, whether or not its base color is known. Discontinued ones stay: an angler may still own one.
    return NextResponse.json({
      ports: ports.rows.map((p) => p.name as string),
      lures: lures.rows.filter((l) => l.active).sort((a, b) => a.lure_type.localeCompare(b.lure_type) || Number(b.size_in ?? 0) - Number(a.size_in ?? 0) || lureName(a).localeCompare(lureName(b))).map((l) => ({
        id: l.id, lure_type: l.lure_type, name: lureName(l), maker: l.maker, model: l.model, size: l.size_label,
        finishes: finishes.rows.filter((f) => f.model_id === l.model_id).map((f) => ({ id: f.id, name: f.name, look: { base_color: f.base_color ?? null, secondary_color: f.secondary_color ?? null, marking: f.marking ?? null, finish_types: f.finish_types ?? [] } })).sort((a, b) => a.name.localeCompare(b.name)),
      })),
    }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (err) {
    console.error("catalog read failed", err);
    return NextResponse.json({ error: "Couldn't load the catalog. Try again." }, { status: 500 });
  }
}
