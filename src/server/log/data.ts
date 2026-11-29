import type { DataNote, DataPass, DataProbe, DataTrip, LogData } from "@/lib/log-stats";
import { lureName } from "../ruleset";

interface Queryable { query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }> }
const iso = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const LURE = `select s.id, m.name as model, k.name as maker, s.size_label, m.is_generic,
    (select count(*) from public.model_sizes x where x.model_id = m.id and x.active)::int as sizes
  from public.model_sizes s join public.models m on m.id = s.model_id join public.makers k on k.id = m.maker_id`;

/**
 * Everything one angler has logged: trips, passes, probe readings and notes, with ports, lures
 * and colors named. Every statement names the angler's id, because this connection bypasses
 * row-level security. Nothing of anyone else's can come back.
 */
export async function loadLogData(q: Queryable, userId: string): Promise<LogData> {
  const [trips, passes, probes, notes, lures] = await Promise.all([
    q.query(`select t.id, p.name as port, t.started_at, t.ended_at, t.lines, t.clarity, t.speed_source
             from public.trips t join public.ports p on p.id = t.port_id where t.user_id = $1 order by t.started_at desc`, [userId]),
    q.query(`select x.id, x.trip_id, p.name as port, x.line_name, x.started_at, x.ended_at, x.lure_type, x.lure_id, x.finish_id, c.maker_color_name as finish_name,
               x.attractor_id, x.attractor_finish_id, x.leader_in, x.lure_depth_ft, x.speed_mph, x.speed_source, x.break_depth_ft, x.water_depth_ft, x.clarity,
               x.lat, x.lon, x.outcome, x.hit_at, x.species, x.recommendation_id, x.lure_temp_f, x.sky, x.notes
             from public.passes x join public.trips t on t.id = x.trip_id join public.ports p on p.id = t.port_id left join public.colorways c on c.id = x.finish_id
             where t.user_id = $1 order by x.started_at desc, x.created_at desc, x.id`, [userId]),
    q.query(`select r.id, r.trip_id, p.name as port, r.taken_at, r.lat, r.lon, r.break_depth_ft, r.profile, r.speed_at_ball_mph, r.ball_depth_ft, r.surface_speed_mph
             from public.probe_readings r left join public.trips t on t.id = r.trip_id and t.user_id = $1 left join public.ports p on p.id = t.port_id
             where r.user_id = $1 order by r.taken_at desc`, [userId]),
    q.query(`select n.id, n.subject_type, n.subject_id, n.body, n.pinned, n.created_at as written_at,
               case when n.subject_type = 'port' then (select name from public.ports where id = n.subject_id) end as port_name,
               case when n.subject_type = 'trip' then (select p.name from public.trips t join public.ports p on p.id = t.port_id where t.id = n.subject_id and t.user_id = $1) end as trip_port,
               case when n.subject_type = 'trip' then (select t.started_at from public.trips t where t.id = n.subject_id and t.user_id = $1) end as trip_started
             from public.notes n where n.user_id = $1 order by n.created_at desc`, [userId]),
    q.query(LURE),
  ]);
  const lureNames = new Map(lures.rows.map((l) => [l.id as string, lureName(l as Parameters<typeof lureName>[0])]));
  const day = (v: unknown) => new Date(v as string).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Detroit" });
  return {
    trips: trips.rows.map((t): DataTrip => ({ ...(t as unknown as DataTrip), started_at: iso(t.started_at)!, ended_at: iso(t.ended_at) })),
    passes: passes.rows.map((p): DataPass => ({
      ...(p as unknown as DataPass), started_at: iso(p.started_at)!, ended_at: iso(p.ended_at)!, hit_at: iso(p.hit_at),
      lure_name: p.lure_id ? lureNames.get(p.lure_id as string) ?? null : null,
      leader_in: num(p.leader_in), lure_depth_ft: num(p.lure_depth_ft), speed_mph: num(p.speed_mph), break_depth_ft: num(p.break_depth_ft), water_depth_ft: num(p.water_depth_ft), lure_temp_f: num(p.lure_temp_f),
    })),
    probes: probes.rows.map((r): DataProbe => ({
      ...(r as unknown as DataProbe), taken_at: iso(r.taken_at)!, break_depth_ft: num(r.break_depth_ft), speed_at_ball_mph: num(r.speed_at_ball_mph),
      ball_depth_ft: num(r.ball_depth_ft), surface_speed_mph: num(r.surface_speed_mph),
    })),
    notes: notes.rows.map((n): DataNote => ({
      id: n.id as string, subject_type: n.subject_type as DataNote["subject_type"], subject_id: (n.subject_id as string | null) ?? null, body: n.body as string, pinned: n.pinned as boolean, written_at: iso(n.written_at)!,
      port: (n.port_name as string | null) ?? (n.trip_port as string | null) ?? null,
      subject: n.subject_type === "port" ? (n.port_name as string | null) : n.subject_type === "lure" ? lureNames.get(n.subject_id as string) ?? "A lure no longer in the catalog"
        : n.subject_type === "trip" ? (n.trip_port ? `Trip at ${n.trip_port as string}, ${day(n.trip_started)}` : "A trip") : "A pattern, on its own",
    })),
  };
}

/** How many passes a port and month needs before the personal results stage runs. */
export async function minPersonalPasses(q: Queryable): Promise<number> {
  const v = Number((await q.query("select value from public.thresholds where name = 'min_personal_passes'")).rows[0]?.value);
  return Number.isFinite(v) && v > 0 ? v : 20;
}
