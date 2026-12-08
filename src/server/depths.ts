/**
 * Dive depths in the database (docs/LAKES-WALLEYE-SPEC.md, section 7): the angler's own list, the depth a pass
 * measured when it ticked bottom, the anglers' shared figure, and a maker's printed figures. Every statement names
 * the angler's id, because this connection bypasses row-level security.
 */
import type { Setup, SpreadLine } from "@recommender/engine";
import { depthFor, deviceWords, feetOutBand, leadFor, type DepthAnswer, type DepthInput, type DepthQuery, type DiveObservation, type MyDepth } from "@/lib/dive-depth";
import type { Queryable } from "./db";

export { deviceWords };

const COLUMNS = "o.id, o.lure_model_id, o.device_id, o.line_type, o.line_test_lb, o.feet_out, o.speed_mph, o.depth_ft, o.method, o.created_at, o.source_url, o.source_note";
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const toRow = (r: Record<string, unknown>): DiveObservation => ({
  id: r.id as string, lure_model_id: (r.lure_model_id as string | null) ?? null, device_id: (r.device_id as string | null) ?? null,
  line_type: (r.line_type as string | null) ?? null, line_test_lb: num(r.line_test_lb), feet_out: Number(r.feet_out), speed_mph: num(r.speed_mph), depth_ft: Number(r.depth_ft),
  method: r.method as DiveObservation["method"], created_at: new Date(r.created_at as string).toISOString(),
  source_url: (r.source_url as string | null) ?? null, source_note: (r.source_note as string | null) ?? null,
});

/** My depths: the angler's own rows, newest first, each lure named as the catalog names it. */
export async function listMyDepths(q: Queryable, userId: string): Promise<MyDepth[]> {
  const { rows } = await q.query(
    `select ${COLUMNS}, case when m.id is null then null else k.name || ' ' || m.name end as lure_name
     from public.dive_observations o left join public.models m on m.id = o.lure_model_id left join public.makers k on k.id = m.maker_id
     where o.user_id = $1 order by o.created_at desc, o.id`, [userId]);
  return rows.map((r) => ({ ...toRow(r), lure_name: (r.lure_name as string | null) ?? null }));
}

/** The lures a depth can be kept for: every model with a walleye size, named by maker. */
export async function depthLures(q: Queryable): Promise<{ id: string; name: string; lure_type: string }[]> {
  const { rows } = await q.query(
    `select m.id, k.name || ' ' || m.name as name, m.lure_type from public.models m join public.makers k on k.id = m.maker_id
     where m.active and k.active and exists (select 1 from public.model_sizes s where s.model_id = m.id and s.active and s.target = 'walleye')
     order by m.lure_type, name`);
  return rows as { id: string; name: string; lure_type: string }[];
}

/** A depth typed in by hand. "unknown_lure" when the lure is not in the catalog. */
export async function addDepth(q: Queryable, userId: string, d: DepthInput): Promise<{ ok: true; id: string } | { ok: false; error: "unknown_lure" }> {
  if (d.lure_model_id && !(await q.query("select 1 from public.models where id = $1", [d.lure_model_id])).rowCount) return { ok: false, error: "unknown_lure" };
  const { rows } = await q.query(
    `insert into public.dive_observations (user_id, lure_model_id, device_id, line_type, line_test_lb, feet_out, speed_mph, depth_ft, method)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'typed') returning id`,
    [userId, d.lure_model_id, d.device_id, d.line_type, d.line_test_lb, d.feet_out, d.speed_mph, d.depth_ft]);
  return { ok: true, id: rows[0].id as string };
}

/** Takes one of the angler's own rows away. A row a pass measured also clears the pass's mark, so it is not written again. */
export async function removeDepth(q: Queryable, userId: string, id: string): Promise<boolean> {
  const { rows } = await q.query("delete from public.dive_observations where id = $1 and user_id = $2 returning pass_id", [id, userId]);
  if (rows[0]?.pass_id) await q.query("update public.passes p set ticked_bottom = false from public.trips t where p.id = $1 and t.id = p.trip_id and t.user_id = $2", [rows[0].pass_id, userId]);
  return rows.length > 0;
}

/**
 * A pass that ticked bottom is a measured dive depth: the water depth at that moment, with the lure and the feet of
 * line out. It needs all three; without them the mark is kept on the pass and no depth is written. A pass that no
 * longer says it ticked bottom has its depth taken away. The pass must be this angler's.
 */
export async function depthFromPass(q: Queryable, userId: string, passId: string): Promise<"written" | "removed" | "none"> {
  const p = (await q.query(
    `select x.ticked_bottom, s.model_id, x.lead_ft, x.water_depth_ft, x.speed_mph, x.delivery_method, x.weight_oz, x.leadcore_colors, x.diver_model, x.diver_setting, coalesce(x.hit_at, x.ended_at) as at
     from public.passes x join public.trips t on t.id = x.trip_id left join public.model_sizes s on s.id = x.lure_id where x.id = $1 and t.user_id = $2`, [passId, userId])).rows[0];
  if (!p) return "none";
  const device = deviceWords({ delivery_method: p.delivery_method, weight_oz: num(p.weight_oz), leadcore_colors: num(p.leadcore_colors), diver_model: p.diver_model, diver_setting: num(p.diver_setting) });
  const usable = p.ticked_bottom && (p.model_id || device) && Number(p.lead_ft) > 0 && Number(p.water_depth_ft) > 0 && Number(p.water_depth_ft) <= 400;
  if (!usable) return (await q.query("delete from public.dive_observations where pass_id = $1 and user_id = $2", [passId, userId])).rowCount ? "removed" : "none";
  await q.query(
    `insert into public.dive_observations (user_id, pass_id, lure_model_id, device_id, feet_out, speed_mph, depth_ft, method, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'ticked_bottom', $8)
     on conflict (pass_id) do update set lure_model_id = excluded.lure_model_id, device_id = excluded.device_id, feet_out = excluded.feet_out, speed_mph = excluded.speed_mph, depth_ft = excluded.depth_ft, created_at = excluded.created_at
     where dive_observations.user_id = excluded.user_id`,
    [userId, passId, p.model_id ?? null, device, p.lead_ft, p.speed_mph, p.water_depth_ft, p.at]);
  return "written";
}

const KEY = `coalesce(o.lure_model_id::text, '') = coalesce($1::text, '') and lower(coalesce(o.device_id, '')) = lower(coalesce($2::text, ''))
  and coalesce(o.line_type, '') = coalesce($3::text, '') and coalesce(o.line_test_lb, -1) = coalesce($4::numeric, -1) and round(o.feet_out / 10) * 10 = $5`;
const keyOf = (k: DepthQuery) => [k.lure_model_id, k.device_id?.trim() || null, k.line_type, k.line_test_lb, feetOutBand(k.feet_out)];

/**
 * The shared figure: ticked-bottom depths for the same lure, line class and feet out, from anglers who said yes to
 * improving the app. Each angler counts once (their own middle depth), and the figure is the middle of those. Null
 * until anyone has one; the caller shows it only at the floor of anglers.
 */
export async function sharedDepth(q: Queryable, k: DepthQuery): Promise<{ depth_ft: number; anglers: number } | null> {
  const row = (await q.query(
    `select percentile_cont(0.5) within group (order by per.depth)::float as depth_ft, count(*)::int as anglers from (
       select percentile_cont(0.5) within group (order by o.depth_ft) as depth
       from public.dive_observations o join public.angler_choices a on a.user_id = o.user_id and a.improve_app = 'yes'
       where o.method = 'ticked_bottom' and ${KEY} group by o.user_id) per`, keyOf(k))).rows[0];
  return row && row.anglers > 0 ? { depth_ft: Math.round(Number(row.depth_ft) * 10) / 10, anglers: row.anglers as number } : null;
}

/** The depth to show an angler for a lure, line and feet out, with where it came from. A visitor with no account has no depths of their own. */
export async function lookupDepth(q: Queryable, userId: string | null, k: DepthQuery): Promise<DepthAnswer> {
  const [mine, shared, maker, floor] = await Promise.all([
    userId ? q.query(`select ${COLUMNS} from public.dive_observations o where o.user_id = $6 and ${KEY}`, [...keyOf(k), userId]) : Promise.resolve({ rows: [] }),
    sharedDepth(q, k),
    q.query(`select ${COLUMNS} from public.dive_observations o where o.method = 'maker' and o.user_id is null and ${KEY} order by o.created_at desc`, keyOf(k)),
    q.query("select value from public.thresholds where name = 'min_anglers_stat'"),
  ]);
  const minAnglers = Number(floor.rows[0]?.value);
  return depthFor(k, { mine: mine.rows.map(toRow), shared, maker: maker.rows.map(toRow), minAnglers: Number.isFinite(minAnglers) && minAnglers > 0 ? minAnglers : 5 });
}

/**
 * A walleye spread's leads (docs/LAKES-WALLEYE-SPEC.md, section 7): for each line, the feet of line out that put the
 * same lure behind the same weight or diver at the line's depth, from the angler's own depths and nowhere else. A
 * line with no such depth keeps an empty lead. A downrigger's depth is set at the ball, so it is not looked up.
 */
export async function spreadLeads(q: Queryable, userId: string, spread: readonly SpreadLine[], setups: readonly Setup[]): Promise<SpreadLine[]> {
  const mine = (await q.query(`select ${COLUMNS} from public.dive_observations o where o.user_id = $1 and o.method <> 'maker' order by o.created_at desc`, [userId])).rows.map(toRow);
  if (!mine.length) return spread.map((l) => ({ ...l, lead: null }));
  const sizes = setups.map((s) => s.lure_id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const models = new Map((await q.query("select id, model_id from public.model_sizes where id = any($1::uuid[])", [sizes])).rows.map((r) => [r.id as string, r.model_id as string]));
  return spread.map((l) => {
    const setup = setups.find((s) => s.rank === l.setup_rank);
    if (!setup || !l.delivery || l.delivery.delivery_method === "downrigger") return { ...l, lead: null };
    const lead = leadFor({ lure_model_id: models.get(setup.lure_id) ?? null, device: deviceWords(l.delivery), depth_ft: l.depth_ft, range: setup.depth_ft }, mine);
    return { ...l, lead, delivery: lead ? { ...l.delivery, lead_ft: lead.feet_out } : l.delivery };
  });
}
