/**
 * Port cameras (docs/PORT-CAMERAS.md). The public read gives a port's active cameras; admin adds, edits,
 * reorders and retires them. Nothing here fetches a camera: the card links to the operator's page, or loads
 * NOAA's still or YouTube's player in the angler's browser when asked.
 */
import type pg from "pg";
import { checkWebcam, type Webcam, type WebcamDraft } from "@/lib/webcams";

type Queryable = Pick<pg.Pool, "query">;
const COLUMNS = `w.id, p.name as port, w.name, w.operator, w.operator_type, w.view, w.url, w.embed_kind, w.embed_ref, w.permission_note,
  w.checked_at, w.active, w.sort, w.failed_checks`;
const shape = (r: Record<string, unknown>): Webcam => ({ ...(r as unknown as Webcam), checked_at: r.checked_at ? new Date(r.checked_at as string).toISOString() : null });

/** A port's active cameras, by its name. */
export async function webcamsFor(db: Queryable, port: string): Promise<Webcam[]> {
  const { rows } = await db.query(`select ${COLUMNS} from public.port_webcams w join public.ports p on p.id = w.port_id where p.name = $1 and w.active order by w.sort, w.name`, [port]);
  return rows.map(shape);
}

/** Every camera, active or not, for admin. */
export async function allWebcams(db: Queryable): Promise<Webcam[]> {
  const { rows } = await db.query(`select ${COLUMNS} from public.port_webcams w join public.ports p on p.id = w.port_id order by p.lat desc, w.sort, w.name`);
  return rows.map(shape);
}

export interface WebcamSave extends WebcamDraft { id?: string; port: string; operator_type: string; view: string; sort?: number; active?: boolean }

/** Adds or changes a camera. Returns its problems in words, or its id. */
export async function saveWebcam(db: Queryable, c: WebcamSave): Promise<{ problems: string[] } | { id: string }> {
  const problems = checkWebcam(c);
  if (!["federal", "local", "commercial"].includes(c.operator_type)) problems.push("Say whether the operator is federal, local or commercial.");
  if (problems.length) return { problems };
  const args = [c.port, c.name.trim(), c.operator.trim(), c.operator_type, c.view.trim(), c.url.trim(), c.embed_kind, c.embed_ref?.trim() || null, c.permission_note?.trim() || null, c.sort ?? 0, c.active ?? true];
  try {
    if (c.id) {
      const { rows } = await db.query(
        `update public.port_webcams w set port_id = p.id, name = $2, operator = $3, operator_type = $4, view = $5, url = $6, embed_kind = $7, embed_ref = $8,
           permission_note = $9, sort = $10, active = $11, failed_checks = case when $11 then 0 else w.failed_checks end
         from public.ports p where p.name = $1 and w.id = $12 returning w.id`, [...args, c.id]);
      return rows[0] ? { id: rows[0].id } : { problems: ["There is no such camera or port."] };
    }
    const { rows } = await db.query(
      `insert into public.port_webcams (port_id, name, operator, operator_type, view, url, embed_kind, embed_ref, permission_note, sort, active)
       select id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11 from public.ports where name = $1 returning id`, args);
    return rows[0] ? { id: rows[0].id } : { problems: ["There is no port by that name."] };
  } catch (err) {
    if ((err as { code?: string }).code === "23505") return { problems: ["That port already has a camera by that name."] };
    throw err;
  }
}
