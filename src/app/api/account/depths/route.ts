import { NextResponse } from "next/server";
import { depthInput } from "@/lib/dive-depth";
import { userFrom } from "@/server/auth";
import { db, hasDb } from "@/server/db";
import { addDepth, depthLures, listMyDepths, removeDepth } from "@/server/depths";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** My depths (docs/LAKES-WALLEYE-SPEC.md, section 7): the signed-in angler's own dive depths, and the lures one can be kept for. */
export async function GET(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  try {
    const [depths, lures] = await Promise.all([listMyDepths(db(), user.id), depthLures(db())]);
    return NextResponse.json({ depths, lures }, { headers: noStore });
  } catch (err) {
    console.error("depths read failed", err);
    return NextResponse.json({ error: "Couldn't load your depths. Try again." }, { status: 500 });
  }
}

/** Adds a depth typed in by hand. The device's name is the angler's own words: stored and shown, never acted on. */
export async function POST(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const read = depthInput.safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Check the depth and try again." }, { status: 400 });
  try {
    const added = await addDepth(db(), user.id, read.data);
    if (!added.ok) return NextResponse.json({ error: "That lure is not in the catalog." }, { status: 400 });
    return NextResponse.json({ id: added.id, depths: await listMyDepths(db(), user.id) }, { headers: noStore });
  } catch (err) {
    console.error("depth save failed", err);
    return NextResponse.json({ error: "Couldn't save that depth. Try again." }, { status: 500 });
  }
}

/** Removes one of the angler's own depths, by ?id=. */
export async function DELETE(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "No such depth." }, { status: 400 });
  try {
    await removeDepth(db(), user.id, id);
    return NextResponse.json({ depths: await listMyDepths(db(), user.id) }, { headers: noStore });
  } catch (err) {
    console.error("depth remove failed", err);
    return NextResponse.json({ error: "Couldn't remove that depth. Try again." }, { status: 500 });
  }
}
