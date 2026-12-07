/**
 * My boat on the account (docs/SETUP-FLOW-SPEC.md, Data model): the profile, the named setups and their rods.
 * Every statement names the angler's id from the sign-in token, because the server's connection bypasses
 * row-level security.
 */
import type { RodRow } from "@recommender/engine";
import pg from "pg";
import { boatInput, emptyBoat, targetOf, type Boat, type BoatSetup } from "@/lib/boat";
import type { Queryable } from "./db";

const ROD_FIELDS = ["line_type", "diver_size", "diver_position", "lead_ft", "leadcore_colors", "copper_ft", "on_board", "runs_sliders", "has_probe", "weight_oz", "line_out_ft", "behind_board", "side"] as const;

export async function readBoat(q: Queryable, userId: string): Promise<Boat> {
  const profile = (await q.query(
    `select p.name as default_port, f.preferred_targets, f.people_fishing, f.setup_completed_at, f.setup_skipped_steps
     from public.profiles f left join public.ports p on p.id = f.default_port_id where f.user_id = $1`, [userId])).rows[0];
  const setups = (await q.query("select id, name, is_default, people_fishing, target from public.boat_setups where user_id = $1 order by is_default desc, created_at, name", [userId])).rows;
  const rods = setups.length ? (await q.query(
    `select r.* from public.boat_rods r join public.boat_setups s on s.id = r.setup_id where s.user_id = $1 order by r.setup_id, r.position`, [userId])).rows : [];
  const rodOf = (r: Record<string, unknown>): RodRow => {
    const row: Record<string, unknown> = { rod_type: r.rod_type, count: r.count };
    for (const f of ROD_FIELDS) if (r[f] !== null && r[f] !== undefined) row[f] = typeof r[f] === "string" && ["lead_ft", "weight_oz", "line_out_ft"].includes(f) ? Number(r[f]) : r[f];
    return row as unknown as RodRow;
  };
  return {
    ...emptyBoat(),
    ...(profile ? {
      default_port: profile.default_port ?? null, preferred_targets: profile.preferred_targets ?? [], people_fishing: profile.people_fishing ?? null,
      setup_completed_at: profile.setup_completed_at ? new Date(profile.setup_completed_at).toISOString() : null, setup_skipped_steps: profile.setup_skipped_steps ?? [],
    } : {}),
    setups: setups.map((s): BoatSetup => ({ id: s.id, name: s.name, is_default: s.is_default, people_fishing: s.people_fishing ?? null, target: s.target === "walleye" ? "walleye" : "salmon_trout", rods: rods.filter((r) => r.setup_id === s.id).map(rodOf) })),
  };
}

/** Runs the statements in one transaction: on a pool, on its own client; on a client the caller holds, as they are. */
async function inTransaction<T>(q: Queryable, fn: (c: Queryable) => Promise<T>): Promise<T> {
  if (!(q instanceof pg.Pool)) return fn(q);
  const c = await q.connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (err) { await c.query("rollback"); throw err; } finally { c.release(); }
}

/**
 * Saves the angler's boat: the profile, and the setups as given (a setup keeps its id, its rods are replaced, and
 * setups left out are removed). The first setup is the default unless one is marked. `onlyIfEmpty` writes nothing
 * to an account that already has a setup: a device's setup never replaces the account's.
 */
export async function saveBoat(q: Queryable, userId: string, raw: Boat, opts: { onlyIfEmpty?: boolean } = {}): Promise<{ written: boolean }> {
  const b = boatInput.parse(raw);
  return inTransaction(q, async (c) => {
    // One angler's saves are taken one at a time.
    await c.query("select pg_advisory_xact_lock(hashtext('boat:' || $1))", [userId]);
    if (opts.onlyIfEmpty) {
      const had = (await c.query(
        `select exists (select 1 from public.boat_setups where user_id = $1)
           or exists (select 1 from public.profiles where user_id = $1 and (default_port_id is not null or preferred_targets <> '{}' or people_fishing is not null or setup_completed_at is not null)) as had`, [userId])).rows[0].had;
      if (had) return { written: false };
    }
    await c.query(
      `insert into public.profiles (user_id, default_port_id, preferred_targets, people_fishing, setup_completed_at, setup_skipped_steps)
       values ($1, (select id from public.ports where name = $2), $3, $4, $5, $6)
       on conflict (user_id) do update set default_port_id = excluded.default_port_id, preferred_targets = excluded.preferred_targets, people_fishing = excluded.people_fishing,
         setup_completed_at = excluded.setup_completed_at, setup_skipped_steps = excluded.setup_skipped_steps`,
      [userId, b.default_port, b.preferred_targets, b.people_fishing, b.setup_completed_at, b.setup_skipped_steps]);
    // The home port Home and the summaries read is the same port.
    await c.query(`insert into public.angler_choices (user_id, home_port) values ($1, $2) on conflict (user_id) do update set home_port = excluded.home_port`, [userId, b.default_port]);

    const own = new Set<string>((await c.query("select id from public.boat_setups where user_id = $1", [userId])).rows.map((r) => r.id));
    // One default for each target (docs/LAKES-WALLEYE-SPEC.md, section 6): the one marked, else that target's first.
    const defaults = new Set<number>();
    for (const target of ["salmon_trout", "walleye"] as const) {
      const mine = b.setups.map((s, i) => ({ s, i })).filter((x) => targetOf(x.s) === target);
      const pick = mine.find((x) => x.s.is_default) ?? mine[0];
      if (pick) defaults.add(pick.i);
    }
    const keep: string[] = [];
    await c.query("update public.boat_setups set is_default = false where user_id = $1", [userId]);
    for (const [i, s] of b.setups.entries()) {
      const isDefault = defaults.has(i), target = targetOf(s);
      let id = s.id && own.has(s.id) ? s.id : null;
      if (id) await c.query("update public.boat_setups set name = $3, is_default = $4, people_fishing = $5, target = $6 where id = $1 and user_id = $2", [id, userId, s.name, isDefault, s.people_fishing, target]);
      else id = (await c.query("insert into public.boat_setups (user_id, name, is_default, people_fishing, target) values ($1, $2, $3, $4, $5) returning id", [userId, s.name, isDefault, s.people_fishing, target])).rows[0].id as string;
      keep.push(id);
      await c.query("delete from public.boat_rods where setup_id = $1", [id]);
      for (const [position, r] of s.rods.entries()) {
        await c.query(
          `insert into public.boat_rods (setup_id, rod_type, count, ${ROD_FIELDS.join(", ")}, position) values ($1, $2, $3, ${ROD_FIELDS.map((_, k) => `$${k + 4}`).join(", ")}, $${ROD_FIELDS.length + 4})`,
          [id, r.rod_type, r.count, ...ROD_FIELDS.map((f) => r[f] ?? null), position]);
      }
    }
    await c.query("delete from public.boat_setups where user_id = $1 and not (id = any($2::uuid[]))", [userId, keep]);
    return { written: true };
  });
}

/** A trip's setup, kept only when it is the angler's own. */
export async function ownSetup(q: Queryable, userId: string, setupId: string | null | undefined): Promise<string | null> {
  if (!setupId) return null;
  return (await q.query("select id from public.boat_setups where id = $1 and user_id = $2", [setupId, userId])).rows[0]?.id ?? null;
}
