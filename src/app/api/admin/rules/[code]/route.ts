import { NextResponse } from "next/server";
import { restoreRule, setRuleEnabled, updateRule } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/**
 * Changes one rule: turns it on or off ({ enabled }), saves an edit ({ edit }), or puts an older
 * version back ({ restore }). Each is a new version, kept in the rule's history with who made it.
 * The next recommendation reads the table, so no deploy is needed. Owner only.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const code = (await params).code;
  try {
    if (body && typeof body.enabled === "boolean" && Object.keys(body).length === 1) {
      const rule = await setRuleEnabled(db(), code, body.enabled, who.user.id);
      return rule ? NextResponse.json({ rule }, { headers: NO_STORE }) : NextResponse.json({ error: "No rule with that code." }, { status: 404 });
    }
    const saved = body && "edit" in body && Object.keys(body).length === 1 ? await updateRule(db(), code, body.edit, who.user.id)
      : body && typeof body.restore === "number" && Object.keys(body).length === 1 ? await restoreRule(db(), code, body.restore, who.user.id) : null;
    if (!saved) return NextResponse.json({ error: "Send enabled, an edit, or a version to restore." }, { status: 400 });
    if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.error.startsWith("No rule") ? 404 : 400 });
    return NextResponse.json({ rule: saved.rule }, { headers: NO_STORE });
  } catch (err) {
    console.error("rule update failed", err);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}
