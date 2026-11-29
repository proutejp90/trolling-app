import { NextResponse } from "next/server";
import { listConflicts, listRules, listThresholds } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** Everything the first admin screens show: rules, thresholds and what logs and rules disagree on. Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  try {
    const [rules, thresholds, conflicts] = await Promise.all([listRules(db()), listThresholds(db()), listConflicts(db())]);
    return NextResponse.json({ rules, thresholds, conflicts, owner: who.user.email }, { headers: NO_STORE });
  } catch (err) {
    console.error("admin overview failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}
