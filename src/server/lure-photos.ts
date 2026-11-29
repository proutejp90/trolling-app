/**
 * Which photo a colorway shows: its own primary photo, else another of its own, else its
 * model's. With none of those the screen draws a swatch, so every lure shows something.
 *
 * A photo is shown only when it is not hidden, is not an angler's private photo, its maker has
 * not asked for photos to be taken down, and its rights allow it: the owner's own and those with
 * permission on file always, the rest only while `show_unverified_photos` is on.
 */
import type { Queryable } from "./db";

export interface LurePhoto { thumb: string; card: string; full: string; credit: string | null }

const base = () => `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "")}/storage/v1/object/public/lure-photos`;
/** A photo is stored once in three sizes under its path: 96, 320 and 1024 px on the long edge. */
const sized = (path: string, px: 96 | 320 | 1024) => `${base()}/${path.split("/").map(encodeURIComponent).join("/")}/${px}.webp`;

export async function lurePhotos(q: Queryable, colorwayIds: string[], showUnverified: boolean): Promise<Map<string, LurePhoto>> {
  const ids = colorwayIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return new Map();
  const { rows } = await q.query(
    `select distinct on (c.id) c.id as colorway_id, p.storage_path, p.rights_status, coalesce(p.credit, k.name) as credit
     from public.colorways c
     join public.models m on m.id = c.model_id
     join public.makers k on k.id = m.maker_id and k.photos_allowed
     join public.lure_photos p on (p.colorway_id = c.id or (p.colorway_id is null and p.model_id = c.model_id))
     where c.id = any($1::uuid[]) and not p.hidden and p.source_type <> 'angler'
       and (p.rights_status in ('owned', 'permission_granted') or $2)
     order by c.id, (p.colorway_id is not null) desc, p.is_primary desc, p.created_at, p.id`,
    [ids, showUnverified]);
  return new Map(rows.map((r) => [r.colorway_id as string, {
    thumb: sized(r.storage_path, 96), card: sized(r.storage_path, 320), full: sized(r.storage_path, 1024),
    credit: r.rights_status === "owned" ? null : `Photo: ${r.credit}`,
  }]));
}
