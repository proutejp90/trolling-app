/** Rules, thresholds, catalog and ports: from Postgres when it is configured, else the bundled seed. */
import type { Catalog, CatalogLure, Rule, Threshold } from "@recommender/engine";
import * as bundled from "@/lib/ruleset";
import type { PortRow } from "./conditions";
import { scopedThresholds, type ThresholdScopeRow } from "@/lib/threshold-scope";
import type { Queryable } from "./db";
import { portWorked } from "./lakes";

export interface Ruleset { rules: Rule[]; thresholds: Threshold[]; threshold_scopes: ThresholdScopeRow[]; catalog: Catalog; /** The walleye lures, for a walleye port. Never mixed into `catalog`. */ walleye_catalog?: Catalog; ports: PortRow[]; source: "database" | "bundled"; /** Each lure's model and maker apart, by lure id, for the screens. The engine never reads it. */ lure_parts?: Record<string, { model: string; maker: string | null }> }

/**
 * The ruleset as one port reads it: each threshold's value for the port's basin, else its lake, else the default, and
 * the lures for the fish the port is for. Walleye lures reach a recommendation only this way.
 */
export function rulesetForPort(ruleset: Ruleset, port: Pick<PortRow, "lake" | "basin">, species?: string | null): Ruleset {
  const catalog = species === "walleye" ? ruleset.walleye_catalog ?? { lures: [] } : ruleset.catalog;
  if (!ruleset.threshold_scopes.length) return catalog === ruleset.catalog ? ruleset : { ...ruleset, catalog };
  return { ...ruleset, catalog, thresholds: scopedThresholds(ruleset.thresholds, ruleset.threshold_scopes, { lake: port.lake ?? null, basin: port.basin ?? null, species }) };
}

export function bundledRuleset(): Ruleset {
  return {
    rules: bundled.rules, thresholds: bundled.thresholds, threshold_scopes: [], catalog: bundled.catalog, source: "bundled",
    ports: bundled.ports.map((p) => ({ id: null, name: p.name, shore: p.shore, lat: p.lat, lon: p.lon })),
  };
}

/**
 * A lure as an angler reads it: maker, model and size. A generic stand-in is named by its model
 * alone, and a size is said only when the model comes in more than one.
 */
export function lureName(row: { maker: string; model: string; size_label: string; is_generic: boolean; sizes: number }): string {
  const name = row.is_generic ? row.model : `${row.maker} ${row.model}`;
  return row.sizes > 1 ? `${name}, ${row.size_label}` : name;
}
/**
 * The same lure in two parts, for a row that puts the model ahead of the maker so a cut-off line loses the maker
 * first (docs/HOME-POLISH.md, 7). The model carries the size when the model comes in more than one.
 */
export function lureParts(row: { maker: string; model: string; size_label: string; is_generic: boolean; sizes: number }): { model: string; maker: string | null } {
  return { model: Number(row.sizes) > 1 ? `${row.model}, ${row.size_label}` : row.model, maker: row.is_generic ? null : row.maker };
}

/** The pattern word the color rules match on, from what the catalog records about a colorway. */
export function rulePattern(row: { marking: string | null; secondary_color: string | null; pattern_name: string | null }): string | null {
  if (row.marking === "ladder") return "ladderback";
  if (row.secondary_color) return `${row.secondary_color} back`;
  return row.pattern_name ? row.pattern_name.toLowerCase() : null;
}

/** The catalog in the engine's terms: a lure is a size of a model, a finish is a colorway whose base color is known. */
/**
 * A lure is for salmon and trout or for walleye (`model_sizes.target`). The log's pickers and voice are salmon and
 * trout screens, so they read only those. A recommendation reads the walleye lures for a walleye port
 * (`rulesetForPort`), and the salmon and trout lures everywhere else.
 */
export const catalogLuresSql = (target: "salmon_trout" | "walleye") => `
  select s.id, m.lure_type, k.name as maker, m.name as model, s.size_label, m.is_generic, k.is_house_brand, s.length_in as size_in,
         m.speed_min_mph, m.speed_max_mph, m.body_style, (m.is_generic or m.name like '%(placeholder)%') as is_placeholder, (s.active and m.active and k.active) as active, s.model_id,
         (select count(*) from public.model_sizes x where x.model_id = m.id and x.active and x.target = s.target)::int as sizes
  from public.model_sizes s join public.models m on m.id = s.model_id join public.makers k on k.id = m.maker_id
  where s.target = '${target}'
  order by m.lure_type, s.length_in nulls last, k.name, m.name`;
export const CATALOG_LURES_SQL = catalogLuresSql("salmon_trout");
export const CATALOG_COLORWAYS_SQL = `
  select c.id, c.model_id, c.maker_color_name as name, v.base_color, c.finish_types, v.marking, v.secondary_color, p.canonical_name as pattern_name, c.pattern_id::text as pattern_id, v.eligible
  from public.colorways c join public.colorway_colors v on v.colorway_id = c.id left join public.patterns p on p.id = c.pattern_id
  where c.approved order by c.created_at, c.maker_color_name`;

export async function loadRuleset(q: Queryable): Promise<Ruleset> {
  const [rules, thresholds, scopes, lures, walleyeLures, finishes, ports] = await Promise.all([
    q.query(`select code, stage, priority, "when", recommend, tags, source_note, lakes, species, enabled, version from public.rules`),
    q.query("select name, value, unit, is_owner_estimate, note from public.thresholds"),
    q.query("select name, value, species, lake, basin from public.threshold_scopes"),
    q.query(CATALOG_LURES_SQL),
    q.query(catalogLuresSql("walleye")),
    q.query(CATALOG_COLORWAYS_SQL),
    // A port on a lake that is off is not recommended for; one on a lake in testing is, so the owner can try it.
    q.query(`select id, name, shore, lat, lon, time_zone, lake, basin, target_species from public.ports where ${portWorked()} order by lat`),
  ]);
  const n = (v: unknown) => (v === null ? null : Number(v));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const toLures = (rows: any[]): CatalogLure[] => rows.map((l): CatalogLure => ({
        id: l.id, lure_type: l.lure_type, name: lureName(l), is_house_brand: l.is_house_brand, active: l.active, body_style: l.body_style ?? null, is_placeholder: Boolean(l.is_placeholder),
        size_in: n(l.size_in), speed_min_mph: n(l.speed_min_mph), speed_max_mph: n(l.speed_max_mph),
        // A colorway whose base color nobody has confirmed can be listed and logged, never recommended on color.
        finishes: finishes.rows.filter((f) => f.model_id === l.model_id && f.eligible).map((f) => ({
          id: f.id, name: f.name, base_color: f.base_color, color_family: f.base_color, finish_types: f.finish_types, pattern: rulePattern(f), active: true, secondary_color: f.secondary_color ?? null, marking: f.marking ?? null, pattern_id: f.pattern_id ?? null,
        })),
      }));
  return {
    source: "database",
    rules: rules.rows as Rule[],
    thresholds: thresholds.rows as Threshold[],
    threshold_scopes: scopes.rows as ThresholdScopeRow[],
    ports: ports.rows as PortRow[],
    catalog: { lures: toLures(lures.rows) },
    walleye_catalog: { lures: toLures(walleyeLures.rows) },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    lure_parts: Object.fromEntries([...lures.rows, ...walleyeLures.rows].map((l: any) => [l.id, lureParts(l)])),
  };
}
