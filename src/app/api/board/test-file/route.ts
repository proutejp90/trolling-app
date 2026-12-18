import { NextResponse } from "next/server";
import { memoryStoreForApp } from "@/server/board/store";

export const dynamic = "force-dynamic";

/**
 * The e2e build's stand-in for storage: only when BOARD_STORE=memory, which only `npm run build:e2e` sets. Anywhere
 * else it answers 404, and photos go straight to Supabase Storage.
 */
export async function PUT(request: Request) {
  const store = memoryStoreForApp();
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!store || !path.startsWith("incoming/")) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > 2 * 1024 * 1024) return NextResponse.json({ error: "Too large." }, { status: 413 });
  await store.put(path, bytes, request.headers.get("content-type") ?? "image/jpeg");
  return NextResponse.json({ ok: true });
}
export async function GET(request: Request) {
  const store = memoryStoreForApp();
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const file = store ? await store.get(path) : null;
  if (!file) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return new NextResponse(Buffer.from(file), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
}
