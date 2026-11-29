import { NextResponse } from "next/server";
import { z } from "zod";
import { setRuleEnabled } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";
const body = z.object({ enabled: z.boolean() }).strict();

/** Turns one rule on or off. The next recommendation reads the table, so no deploy is needed. Owner only. */
export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Send enabled as true or false." }, { status: 400 });
  try {
    const rule = await setRuleEnabled(db(), (await params).code, parsed.data.enabled);
    if (!rule) return NextResponse.json({ error: "No rule with that code." }, { status: 404 });
    return NextResponse.json({ rule }, { headers: NO_STORE });
  } catch (err) {
    console.error("rule update failed", err);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}
