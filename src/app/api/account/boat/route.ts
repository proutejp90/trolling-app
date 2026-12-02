import { NextResponse } from "next/server";
import { boatInput, type Boat } from "@/lib/boat";
import { userFrom } from "@/server/auth";
import { readBoat, saveBoat } from "@/server/boat";
import { db, hasDb } from "@/server/db";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** The signed-in angler's boat: default port, preferred targets, people fishing and named setups (docs/SETUP-FLOW-SPEC.md). */
export async function GET(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  try { return NextResponse.json(await readBoat(db(), user.id), { headers: noStore }); } catch (err) {
    console.error("boat read failed", err);
    return NextResponse.json({ error: "Couldn't load your boat. Try again." }, { status: 500 });
  }
}

/**
 * Saves the whole boat. With ?only_if_empty=1 (a setup made on a device before sign-in) nothing is written to an
 * account that already has one; the answer says which, and carries the account's boat either way.
 */
export async function PUT(request: Request) {
  const user = await userFrom(request);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!hasDb()) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const read = boatInput.safeParse(await request.json().catch(() => null));
  if (!read.success) return NextResponse.json({ error: "Check the boat and try again." }, { status: 400 });
  try {
    const onlyIfEmpty = new URL(request.url).searchParams.get("only_if_empty") === "1";
    const { written } = await saveBoat(db(), user.id, read.data as Boat, { onlyIfEmpty });
    return NextResponse.json({ written, boat: await readBoat(db(), user.id) }, { headers: noStore });
  } catch (err) {
    console.error("boat save failed", err);
    return NextResponse.json({ error: "Couldn't save your boat. Try again." }, { status: 500 });
  }
}
