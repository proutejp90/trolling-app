import { accessToken } from "@/lib/supabase";

/** An admin API call, carrying the owner's sign-in token. */
export async function call(path: string, init?: RequestInit): Promise<Response> {
  const token = await accessToken().catch(() => null);
  return fetch(path, { ...init, headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) } });
}
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
