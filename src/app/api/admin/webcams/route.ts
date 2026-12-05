import { NextResponse } from "next/server";
import { adminFrom, NO_STORE } from "@/server/admin-auth";
import { db } from "@/server/db";
import { activePorts } from "@/server/ports";
import { allWebcams, saveWebcam, type WebcamSave } from "@/server/webcams";

export const dynamic = "force-dynamic";

/** Every camera and the ports they can go on, for the admin Cameras tab (docs/PORT-CAMERAS.md). Owner only. */
export async function GET(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  try {
    return NextResponse.json({ cameras: await allWebcams(db()), ports: (await activePorts()).map((p) => p.name) }, { headers: NO_STORE });
  } catch (err) {
    console.error("admin webcams failed", err);
    return NextResponse.json({ error: "Couldn't load. Try again." }, { status: 500 });
  }
}

/** Adds a camera, or changes one when the body has its id: details, order, retired or back. Owner only. */
export async function POST(request: Request) {
  const who = await adminFrom(request);
  if (who instanceof NextResponse) return who;
  let body: WebcamSave;
  try { body = (await request.json()) as WebcamSave; } catch { return NextResponse.json({ problems: ["That wasn't a camera."] }, { status: 400 }); }
  if (typeof body?.port !== "string" || typeof body.name !== "string" || typeof body.operator !== "string" || typeof body.url !== "string" || typeof body.view !== "string") {
    return NextResponse.json({ problems: ["That wasn't a camera."] }, { status: 400 });
  }
  try {
    const out = await saveWebcam(db(), body);
    return NextResponse.json(out, { status: "problems" in out ? 400 : 200, headers: NO_STORE });
  } catch (err) {
    console.error("admin webcam save failed", err);
    return NextResponse.json({ problems: ["Couldn't save. Try again."] }, { status: 500 });
  }
}
