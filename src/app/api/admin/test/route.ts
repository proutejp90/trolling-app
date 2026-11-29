import { NextResponse } from "next/server";
import { testRules, type Sample } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** Runs a sample through the saved rules, and through a draft of one rule when given. Saves nothing. Owner only. */
export async function POST(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const body = (await request.json().catch(() => null)) as { sample?: Sample; draft?: { code: string; edit: unknown } | null; focus?: string | null } | null;
  if (!body?.sample) return NextResponse.json({ error: "Send a sample to run." }, { status: 400 });
  try {
    return NextResponse.json(await testRules(db(), body.sample, body.draft ?? null, body.focus ?? null), { headers: NO_STORE });
  } catch (err) {
    // What testRules throws is written for the owner to read: which field of the sample or the draft is wrong.
    return NextResponse.json({ error: err instanceof Error ? err.message : "Couldn't run that sample." }, { status: 400 });
  }
}
