import { NextResponse } from "next/server";
import { userFrom, type AuthUser } from "@/server/auth";
import { boardStore, type BoardStore } from "@/server/board/store";
import { hasDb } from "@/server/db";

export const NO_STORE = { "Cache-Control": "private, no-store" };
/** The signed-in angler and the photo store, or the answer that says why not. */
export async function boardAngler(request: Request): Promise<{ user: AuthUser; store: BoardStore } | { refused: NextResponse }> {
  const user = await userFrom(request);
  if (!user) return { refused: NextResponse.json({ error: "Sign in to send a fish to the board." }, { status: 401 }) };
  const store = boardStore();
  if (!hasDb() || !store) return { refused: NextResponse.json({ error: "The port board isn't available right now." }, { status: 503 }) };
  return { user, store };
}
