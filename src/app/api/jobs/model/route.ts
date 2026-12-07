import { NextResponse } from "next/server";
import { db, hasDb } from "@/server/db";
import { currentTime } from "@/server/fetcher";
import { jobAllowed } from "@/server/job-auth";
import { modelSetup, modelUpload, storeModel, SurfaceRefused } from "@/server/jobs/model";
import { loadRuleset } from "@/server/ruleset";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The shared secret, or a token GitHub signed for this repository's lake model workflow on main. */
const allowed = (request: Request) => jobAllowed(request, "lake-model.yml");

/** The lake model job asks which ports to read, then posts what it read. */
export async function GET(request: Request) {
  if (!(await allowed(request))) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  return NextResponse.json(await modelSetup(db(), (await loadRuleset(db())).thresholds));
}

export async function POST(request: Request) {
  if (!(await allowed(request))) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "No database configured." }, { status: 503 });
  const parsed = modelUpload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "The upload is not in the expected shape.", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  try {
    return NextResponse.json(await storeModel(db(), parsed.data, currentTime()));
  } catch (err) {
    if (err instanceof SurfaceRefused) return NextResponse.json({ error: "The grid does not fit the lake it names.", detail: err.message }, { status: 400 });
    throw err;
  }
}
