import { NextResponse } from "next/server";
import { decideSubmission } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** The owner approves, merges, rejects or reopens one lure in the catalog review queue. Owner only. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const sent = (await request.json().catch(() => null)) as { status?: string; merged_into?: string | null } | null;
  const id = (await params).id;
  if (!sent || typeof sent.status !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Send a status." }, { status: 400 });
  try {
    const out = await decideSubmission(db(), id, sent.status as never, sent.merged_into ?? null);
    if (!out.ok) return NextResponse.json({ error: out.error }, { status: out.error.startsWith("No such") ? 404 : 400 });
    return NextResponse.json({ submission: out.submission }, { headers: NO_STORE });
  } catch (err) {
    console.error("submission decision failed", err);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}
