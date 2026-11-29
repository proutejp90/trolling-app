import { NextResponse } from "next/server";
import { setThreshold } from "@/server/admin";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** Saves one threshold's value: a number, or a low and a high number. Owner only. */
export async function PATCH(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  const sent = (await request.json().catch(() => null)) as { value?: unknown } | null;
  if (!sent || !("value" in sent)) return NextResponse.json({ error: "Send a value." }, { status: 400 });
  try {
    const saved = await setThreshold(db(), (await params).name, sent.value);
    if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.error.startsWith("No threshold") ? 404 : 400 });
    return NextResponse.json({ threshold: saved.threshold }, { headers: NO_STORE });
  } catch (err) {
    console.error("threshold update failed", err);
    return NextResponse.json({ error: "Couldn't save. Try again." }, { status: 500 });
  }
}
