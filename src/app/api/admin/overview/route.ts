import { NextResponse } from "next/server";
import { listAudit, listConflicts, listRules, listThresholds } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** Everything the first admin screens show: rules, thresholds and what logs and rules disagree on. Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  try {
    const [rules, thresholds, conflicts, audit] = await Promise.all([listRules(db()), listThresholds(db()), listConflicts(db()), listAudit(db())]);
    return NextResponse.json({ rules, thresholds, conflicts, audit, owner: who.user.email }, { headers: NO_STORE });
  } catch (err) {
    console.error("admin overview failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}
