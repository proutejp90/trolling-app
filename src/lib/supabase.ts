"use client";

/**
 * The phone's side of sign-in. Supabase emails a link, or Google signs the angler in and sends
 * them back; either way the session is kept on that phone. Only the public project address and key are used here.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

/** Null when the app was built without a Supabase project, so screens can say sign-in is unavailable. */
export function supabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
  return client;
}

/** The current sign-in token for a log request, refreshed if it has run out. Null when signed out. */
export async function accessToken(): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

/**
 * The angler this phone was last signed in as, read straight from the phone. With no signal an
 * expired sign-in cannot be renewed, but the log still belongs to the same angler: it is kept
 * under their id and sent once the sign-in is renewed.
 */
export function storedUser(): { id: string; email: string | null } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;
  try {
    const raw = localStorage.getItem(`sb-${new URL(url).hostname.split(".")[0]}-auth-token`);
    const user = raw ? (JSON.parse(raw) as { user?: { id?: unknown; email?: unknown } }).user : null;
    return user && typeof user.id === "string" ? { id: user.id, email: typeof user.email === "string" ? user.email : null } : null;
  } catch { return null; }
}
