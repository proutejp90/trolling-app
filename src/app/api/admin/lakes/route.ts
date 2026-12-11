import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";
import { adminLakes, setLakeState } from "@/server/lakes";

export const dynamic = "force-dynamic";

/** Every lake and its switch, for the admin Lakes tab (docs/LAKES-WALLEYE-SPEC.md, 1). Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  try {
    return NextResponse.json({ lakes: await adminLakes(db()) }, { headers: NO_STORE });
  } catch (err) {
    console.error("admin lakes failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}

/** Turns a lake off, to testing (admins only) or on for everyone. Owner only. */
export async function POST(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  let body: { id?: unknown; state?: unknown };
  try { body = (await request.json()) as { id?: unknown; state?: unknown }; } catch { return NextResponse.json({ problems: ["That wasn't a lake and a setting."] }, { status: 400 }); }
  try {
    const out = await setLakeState(db(), body?.id, body?.state);
    // Home and Weather are built ahead and kept for five minutes: a switch refreshes them, so visitors see it at once.
    if (!("problems" in out)) { revalidatePath("/"); revalidatePath("/weather"); }
    return NextResponse.json(out, { status: "problems" in out ? 400 : 200, headers: NO_STORE });
  } catch (err) {
    console.error("admin lake switch failed", err);
    return NextResponse.json({ problems: ["Couldn't save. Try again."] }, { status: 500 });
  }
}
