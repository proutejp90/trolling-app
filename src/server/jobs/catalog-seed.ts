/**
 * The catalog seed job: reads a catalog file the owner has approved and loads it into the nine
 * catalog tables, then stores one copy of each listed photo in three sizes.
 *
 * It collects nothing by itself. Every maker, model, color and photo link comes from the file;
 * the only pages it fetches are the photo links written there, each one once. Running it again
 * adds nothing that is already in.
 */
import { seedBrandAliases } from "../prices/aliases";
import sharp from "sharp";
import { z } from "zod";
import { parseColorName, type KnownPattern } from "@recommender/engine";
import type { Queryable } from "../db";

const BASE_COLORS = ["red", "orange", "yellow", "chartreuse", "green", "blue", "purple", "pink", "white", "black", "silver", "gold", "copper", "brown"] as const;
const MARKINGS = ["none", "ladder", "lightning", "spatter", "dots", "stripe", "scale", "head"] as const;
export const PHOTO_SIZES = [96, 320, 1024] as const;
/** Larger than any product photo should be; a bigger download is refused, not stored. */
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const PHOTO_FORMATS = ["jpeg", "png", "webp", "avif", "gif"];

const text = z.string().trim().min(1);
const TARGETS = ["salmon_trout", "walleye"] as const;
/** Lure types only walleye are fished with: every size of one is a walleye size. */
const WALLEYE_ONLY = ["crankbait", "crawler_harness"];
const photoSchema = z.object({
  url: z.string().trim().optional(), file: z.string().trim().optional(),
  /** A bigger copy of the same picture, tried first. If it does not load, `url` is used. */
  larger_url: z.string().trim().optional(),
  source_type: z.enum(["own", "maker", "retailer"]), credit: text.optional(),
}).strict();
const fileSchema = z.object({
  approved: z.object({ by: text, on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict().nullable().optional(),
  patterns: z.array(z.object({
    name: text, family: text.optional(), aliases: z.array(text).default([]),
    base_color: z.enum(BASE_COLORS).optional(), secondary_color: z.enum(BASE_COLORS).optional(), marking: z.enum(MARKINGS).optional(),
    /** Whether the owner has seen this base color. A proposed one loads but is not recommended on color. */
    review: z.enum(["needs_review", "approved"]).default("needs_review"),
  }).strict()).default([]),
  makers: z.array(z.object({
    name: text, website: z.string().trim().optional(), is_house_brand: z.boolean().default(false),
    photos_allowed: z.boolean().default(true),
    photo_permission: z.object({ granted_by: text, granted_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), terms: z.string().optional() }).strict().optional(),
    models: z.array(z.object({
      name: text, lure_type: z.enum(["spoon", "plug", "attractor", "fly", "meat_rig", "crankbait", "crawler_harness"]),
      attractor_kind: z.enum(["flasher", "dodger"]).optional(), body_style: text.optional(),
      /** What the model's sizes are for (docs/LAKES-WALLEYE-SPEC.md, section 5). A size can say otherwise. Salmon and trout when not given. */
      target: z.enum(TARGETS).optional(),
      /** A stand-in for a kind of lure no one maker owns, such as a crawler harness by its blade. */
      is_generic: z.boolean().default(false),
      /** A crankbait's lip and the deepest its maker or a shop says it trolls. */
      lip: z.enum(["shallow", "deep"]).optional(), max_dive_ft: z.number().positive().max(100).optional(),
      /** A crawler harness's blade, hooks and bait. */
      blade_style: z.enum(["colorado", "indiana", "willow", "smile"]).optional(), blade_size: z.string().trim().min(1).max(20).optional(),
      hooks: z.union([z.literal(2), z.literal(3)]).optional(), bait: z.enum(["crawler", "artificial"]).optional(),
      speed_min_mph: z.number().min(0).max(10).optional(), speed_max_mph: z.number().min(0).max(10).optional(),
      source_url: z.string().trim().optional(), photo: photoSchema.optional(),
      /** False when nobody has confirmed that every color listed is made in every size listed. */
      colors_in_every_size_verified: z.boolean().default(true),
      sizes: z.array(z.object({ label: text, length_in: z.number().positive().optional(), weight_oz: z.number().positive().optional(), verified: z.boolean().default(true), target: z.enum(TARGETS).optional() }).strict()).default([]),
      colorways: z.array(z.object({
        name: text, pattern: text.optional(), base_color: z.enum(BASE_COLORS).optional(), discontinued: z.boolean().default(false),
        /** Sold by one shop only, or a custom or limited run. The name stays the maker's; this says the rest. */
        edition: z.enum(["standard", "exclusive", "custom", "limited"]).optional(), exclusive_to: text.optional(),
        source_url: z.string().trim().optional(), checked_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        part_numbers: z.record(text).default({}), photo: photoSchema.optional(),
      }).strict()).default([]),
    }).strict()),
  }).strict()),
}).strict();

export interface PlannedPhoto {
  maker: string; model: string; colorway: string | null;
  url: string | null; larger_url: string | null; file: string | null;
  source_type: "own" | "maker" | "retailer"; credit: string | null;
  rights_status: "owned" | "permission_granted" | "unverified"; storage_path: string;
}
export interface CatalogPlan {
  problems: string[];
  /** What the file itself says nobody has confirmed. Kept in the file; the database has no place for it. */
  unverified: string[];
  approved: { by: string; on: string } | null;
  makers: { name: string; website: string | null; is_house_brand: boolean; photos_allowed: boolean; photo_permission: object | null }[];
  models: { maker: string; name: string; lure_type: string; attractor_kind: string; body_style: string | null; speed_min_mph: number | null; speed_max_mph: number | null; source_url: string | null;
    is_generic: boolean; lip: string | null; max_dive_ft: number | null; blade_style: string | null; blade_size: string | null; hooks: number | null; bait: string | null }[];
  sizes: { maker: string; model: string; size_label: string; length_in: number | null; weight_oz: number | null; target: (typeof TARGETS)[number] }[];
  patterns: { canonical_name: string; family: string | null; base_color: string | null; secondary_color: string | null; marking: string; review_status: "reviewed" | "unreviewed" }[];
  aliases: { pattern: string; alias: string }[];
  colorways: {
    maker: string; model: string; maker_color_name: string; pattern: string | null; finish_types: string[]; finish_strength: string;
    back: string | null; blade_color: string | null; tape: string | null; base_color_override: string | null; edition: string; exclusive_to: string | null;
    discontinued: boolean; source_url: string | null; last_checked: string | null; parse_status: "parsed" | "needs_review";
  }[];
  skus: { maker: string; model: string; colorway: string; size: string; maker_code: string; shop_url: string | null }[];
  photos: PlannedPhoto[];
  counts: Record<"makers" | "models" | "sizes" | "patterns" | "aliases" | "colorways" | "skus" | "photos", number>;
}

/** A folder name made from a maker's, model's or color's name. */
export function slug(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unnamed";
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Reads a catalog file into the rows it would write, and lists in words everything wrong with it. Touches nothing. */
export function planCatalog(input: unknown): CatalogPlan {
  const plan: CatalogPlan = {
    problems: [], unverified: [], approved: null, makers: [], models: [], sizes: [], patterns: [], aliases: [], colorways: [], skus: [], photos: [],
    counts: { makers: 0, models: 0, sizes: 0, patterns: 0, aliases: 0, colorways: 0, skus: 0, photos: 0 },
  };
  if (!input || typeof input !== "object" || !Array.isArray((input as { makers?: unknown }).makers)) {
    plan.problems.push("The file is not a catalog: it needs a list of makers.");
    return plan;
  }
  const read = fileSchema.safeParse(input);
  if (!read.success) {
    plan.problems.push(...read.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`));
    return plan;
  }
  const file = read.data;
  plan.approved = file.approved ?? null;

  const known: KnownPattern[] = [];
  for (const p of file.patterns) {
    if (known.some((k) => same(k.canonical_name, p.name))) { plan.problems.push(`The pattern ${p.name} is listed twice.`); continue; }
    known.push({ canonical_name: p.name, aliases: p.aliases });
    if (p.review === "approved" && !p.base_color) plan.problems.push(`The pattern ${p.name} is marked approved but has no base color.`);
    plan.patterns.push({
      canonical_name: p.name, family: p.family ?? null, base_color: p.base_color ?? null, secondary_color: p.secondary_color ?? null, marking: p.marking ?? "none",
      review_status: p.base_color && p.review === "approved" ? "reviewed" : "unreviewed",
    });
    for (const alias of new Set(p.aliases)) plan.aliases.push({ pattern: p.name, alias });
  }

  const paths = new Map<string, string>();
  const photo = (where: string, maker: (typeof file.makers)[number], model: string, colorway: string | null, p: z.infer<typeof photoSchema>) => {
    if (p.url && p.file) return void plan.problems.push(`${where}: give the photo a link or a file, not both.`);
    if (!p.url && !p.file) return void plan.problems.push(`${where}: the photo needs a link or a file.`);
    if (p.file && p.source_type !== "own") return void plan.problems.push(`${where}: only your own photos can come from a file. Give a maker's or retailer's photo as a link.`);
    if (p.url && !/^https:\/\/[^\s/]+\.[^\s/]+\//.test(p.url)) return void plan.problems.push(`${where}: the photo link must start with https://.`);
    if (p.larger_url && !p.url) return void plan.problems.push(`${where}: a larger photo link needs the ordinary link beside it, to fall back on.`);
    if (p.larger_url && !/^https:\/\/[^\s/]+\.[^\s/]+\//.test(p.larger_url)) return void plan.problems.push(`${where}: the larger photo link must start with https://.`);
    if (p.file && (p.file.startsWith("/") || p.file.split(/[\\/]/).includes(".."))) return void plan.problems.push(`${where}: the photo file must sit in the same folder as the catalog file, or under it.`);
    if (p.source_type === "retailer" && !p.credit) return void plan.problems.push(`${where}: a retailer's photo needs a credit naming the retailer.`);
    const storage_path = `catalog/${slug(maker.name)}/${slug(model)}/${colorway === null ? "_model" : slug(colorway)}`;
    const taken = paths.get(storage_path);
    if (taken) return void plan.problems.push(`${where}: its photo would be stored in the same place as the one for ${taken}. Rename one of them.`);
    paths.set(storage_path, where);
    plan.photos.push({
      maker: maker.name, model, colorway, url: p.url ?? null, larger_url: p.larger_url ?? null, file: p.file ?? null, source_type: p.source_type,
      credit: p.credit ?? (p.source_type === "maker" ? maker.name : null),
      rights_status: p.source_type === "own" ? "owned" : p.source_type === "maker" && maker.photo_permission ? "permission_granted" : "unverified",
      storage_path,
    });
  };

  const makersSeen: string[] = [];
  for (const maker of file.makers) {
    if (makersSeen.some((n) => same(n, maker.name))) { plan.problems.push(`${maker.name} is listed twice.`); continue; }
    makersSeen.push(maker.name);
  }
  const done = new Set<string>();
  for (const maker of file.makers) {
    if (done.has(maker.name.toLowerCase())) continue;
    done.add(maker.name.toLowerCase());
    plan.makers.push({ name: maker.name, website: maker.website || null, is_house_brand: maker.is_house_brand, photos_allowed: maker.photos_allowed, photo_permission: maker.photo_permission ?? null });
    const modelsSeen: string[] = [];
    for (const model of maker.models) {
      const at = `${maker.name}, ${model.name}`;
      if (modelsSeen.some((n) => same(n, model.name))) { plan.problems.push(`${maker.name}: ${model.name} is listed twice.`); continue; }
      modelsSeen.push(model.name);
      if (model.speed_min_mph !== undefined && model.speed_max_mph !== undefined && model.speed_min_mph > model.speed_max_mph) plan.problems.push(`${at}: the low speed is above the high speed.`);
      if (model.attractor_kind && model.lure_type !== "attractor") plan.problems.push(`${at}: only an attractor is a flasher or a dodger.`);
      plan.models.push({
        maker: maker.name, name: model.name, lure_type: model.lure_type, attractor_kind: model.attractor_kind ?? "none", body_style: model.body_style ?? null,
        speed_min_mph: model.speed_min_mph ?? null, speed_max_mph: model.speed_max_mph ?? null, source_url: model.source_url || null,
        is_generic: model.is_generic, lip: model.lip ?? null, max_dive_ft: model.max_dive_ft ?? null,
        blade_style: model.blade_style ?? null, blade_size: model.blade_size ?? null, hooks: model.hooks ?? null, bait: model.bait ?? null,
      });
      if ((model.lip || model.max_dive_ft !== undefined) && model.lure_type !== "crankbait") plan.problems.push(`${at}: only a crankbait has a lip or a deepest dive.`);
      if ((model.blade_style || model.blade_size || model.hooks || model.bait) && model.lure_type !== "crawler_harness") plan.problems.push(`${at}: only a crawler harness has a blade, hooks or bait.`);
      if (WALLEYE_ONLY.includes(model.lure_type) && !model.sizes.length) plan.problems.push(`${at}: a ${model.lure_type.replace("_", " ")} needs a size, or nothing can be picked.`);
      const sizes: string[] = [];
      for (const s of model.sizes) {
        if (sizes.some((n) => same(n, s.label))) { plan.problems.push(`${at}: the size ${s.label} is listed twice.`); continue; }
        sizes.push(s.label);
        const target = s.target ?? model.target ?? (WALLEYE_ONLY.includes(model.lure_type) ? "walleye" : "salmon_trout");
        if (WALLEYE_ONLY.includes(model.lure_type) && target !== "walleye") plan.problems.push(`${at}: the size ${s.label} is marked for salmon and trout, and a ${model.lure_type.replace("_", " ")} is a walleye lure.`);
        plan.sizes.push({ maker: maker.name, model: model.name, size_label: s.label, length_in: s.length_in ?? null, weight_oz: s.weight_oz ?? null, target });
        if (!s.verified) plan.unverified.push(`${at}: the size ${s.label} is not verified.`);
      }
      if (!model.colors_in_every_size_verified && sizes.length > 1) plan.unverified.push(`${at}: nobody has confirmed that every color comes in every one of its ${sizes.length} sizes.`);
      if (model.photo) photo(at, maker, model.name, null, model.photo);
      const colors: string[] = [];
      for (const c of model.colorways) {
        const here = `${at}, ${c.name}`;
        if (colors.some((n) => same(n, c.name))) { plan.problems.push(`${at}: ${c.name} is listed twice.`); continue; }
        colors.push(c.name);
        const parsed = parseColorName(c.name, model.lure_type, known);
        let pattern = parsed.pattern;
        if (c.pattern) {
          const named = known.find((k) => same(k.canonical_name, c.pattern!));
          if (named) pattern = named.canonical_name; else plan.problems.push(`${here}: there is no pattern named ${c.pattern} in this file.`);
        }
        // A plain colour word in the name stands as the colour's own base, as long as its pattern is not still waiting for
        // the owner: a proposed colour, word or not, is not recommended until the owner has seen it.
        const waiting = pattern !== null && plan.patterns.some((p) => p.canonical_name === pattern && p.base_color !== null && p.review_status !== "reviewed");
        // On a body bait or a dodger the base is the colour of the side, judged from the photo (docs/TROUT-CATALOG.md):
        // a chrome body is silver whatever the back, and of two colour words the one covering more side leads. The name's word does not decide there.
        const bySide = (model.lure_type === "crankbait" || ["stickbait", "crankbait", "dodger"].includes(model.body_style ?? "")) && pattern !== null && plan.patterns.some((p) => p.canonical_name === pattern && p.base_color !== null);
        plan.colorways.push({
          maker: maker.name, model: model.name, maker_color_name: c.name, pattern, finish_types: parsed.finish_types, finish_strength: parsed.finish_strength,
          back: parsed.back, blade_color: parsed.blade_color, tape: parsed.tape, base_color_override: c.base_color ?? (waiting || bySide ? null : parsed.base_color),
          edition: c.edition ?? parsed.edition, exclusive_to: c.exclusive_to ?? null,
          discontinued: c.discontinued, source_url: c.source_url || null, last_checked: c.checked_on ?? null,
          // A color the file states outright, or a pattern it names, needs no second look.
          parse_status: c.base_color || (c.pattern && pattern) ? "parsed" : parsed.parse_status,
        });
        for (const [size, code] of Object.entries(c.part_numbers)) {
          const label = sizes.find((n) => same(n, size));
          if (!label) { plan.problems.push(`${here}: a part number is given for size ${size}, which this model does not list.`); continue; }
          plan.skus.push({ maker: maker.name, model: model.name, colorway: c.name, size: label, maker_code: code, shop_url: null });
        }
        if (c.photo) photo(here, maker, model.name, c.name, c.photo);
      }
    }
  }
  for (const k of Object.keys(plan.counts) as (keyof CatalogPlan["counts"])[]) plan.counts[k] = plan[k].length;
  return plan;
}

/** How many colors the file gives a base color, and how many of those the rules may use. */
export interface ColorSummary {
  patterns_approved: number; patterns_proposed: number;
  /** Colors with no base color from any source. */
  colors_blank: number;
  /** Colors whose base color comes only from a pattern still waiting for the owner. */
  colors_proposed: number;
  /** Colors the rules can recommend on color: from an approved pattern or a plain color word in the name. */
  colors_recommendable: number;
}
export function colorSummary(plan: CatalogPlan): ColorSummary {
  const pattern = new Map(plan.patterns.map((p) => [p.canonical_name, p]));
  const out: ColorSummary = {
    patterns_approved: plan.patterns.filter((p) => p.base_color && p.review_status === "reviewed").length,
    patterns_proposed: plan.patterns.filter((p) => p.base_color && p.review_status === "unreviewed").length,
    colors_blank: 0, colors_proposed: 0, colors_recommendable: 0,
  };
  for (const c of plan.colorways) {
    const p = c.pattern ? pattern.get(c.pattern) : undefined;
    if (c.base_color_override || (p?.base_color && p.review_status === "reviewed")) { if (!c.discontinued) out.colors_recommendable++; }
    else if (p?.base_color) out.colors_proposed++;
    else out.colors_blank++;
  }
  return out;
}

/**
 * Colors whose name carries a plain color word that differs from their pattern's base color.
 * The name's word wins today (it is stored as the color's override), so the owner should see these.
 */
export function nameColorDisagreements(plan: CatalogPlan): { maker: string; model: string; color: string; name_says: string; pattern_says: string }[] {
  const pattern = new Map(plan.patterns.map((p) => [p.canonical_name, p]));
  return plan.colorways.flatMap((c) => {
    const p = c.pattern ? pattern.get(c.pattern) : undefined;
    return c.base_color_override && p?.base_color && p.base_color !== c.base_color_override
      ? [{ maker: c.maker, model: c.model, color: c.maker_color_name, name_says: c.base_color_override, pattern_says: p.base_color }] : [];
  });
}

export interface ApplyResult {
  added: CatalogPlan["counts"];
  /** Rows already in that the file changed: a pattern's base color or review, a color's pattern. */
  changed: { patterns: number; colorways: number };
}

/**
 * Writes a plan's rows. A row that is already there is left as it is, apart from the facts a
 * re-check of the maker's page changes: the page link, the date checked and whether the color
 * is still made. So the owner's later corrections in the admin are never overwritten.
 * Call inside a transaction.
 */
export async function applyCatalog(q: Queryable, plan: CatalogPlan): Promise<ApplyResult> {
  if (plan.problems.length) throw new Error(`The catalog file has ${plan.problems.length} problem${plan.problems.length === 1 ? "" : "s"}. Nothing was written.`);
  if (!plan.approved) throw new Error("The catalog file is not approved. Fill in who approved it and when; nothing was written.");
  const added = { makers: 0, models: 0, sizes: 0, patterns: 0, aliases: 0, colorways: 0, skus: 0, photos: 0 };
  const changed = { patterns: 0, colorways: 0 };
  const one = async (sql: string, args: unknown[]) => (await q.query(sql, args)).rows[0] as { id: string } | undefined;
  /** The id of the row just added, or of the one already there. */
  const idOf = async (ins: { id: string } | undefined, sql: string, args: unknown[]) => ins?.id ?? (await one(sql, args))!.id;

  const makerId = new Map<string, string>(), modelId = new Map<string, string>(), sizeId = new Map<string, string>(), patternId = new Map<string, string>();
  for (const m of plan.makers) {
    const ins = await one("insert into public.makers (name, website, is_house_brand, photos_allowed, photo_permission) values ($1, $2, $3, $4, $5) on conflict (name) do nothing returning id",
      [m.name, m.website, m.is_house_brand, m.photos_allowed, m.photo_permission ? JSON.stringify(m.photo_permission) : null]);
    if (ins) added.makers++;
    makerId.set(m.name, await idOf(ins, "select id from public.makers where name = $1", [m.name]));
  }
  for (const m of plan.models) {
    const ins = await one(
      `insert into public.models (maker_id, name, lure_type, attractor_kind, body_style, speed_min_mph, speed_max_mph, source_url, is_generic, lip, max_dive_ft, blade_style, blade_size, hooks, bait)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) on conflict (maker_id, name) do nothing returning id`,
      [makerId.get(m.maker), m.name, m.lure_type, m.attractor_kind, m.body_style, m.speed_min_mph, m.speed_max_mph, m.source_url, m.is_generic, m.lip, m.max_dive_ft, m.blade_style, m.blade_size, m.hooks, m.bait]);
    if (ins) added.models++;
    modelId.set(`${m.maker}\n${m.name}`, await idOf(ins, "select id from public.models where maker_id = $1 and name = $2", [makerId.get(m.maker), m.name]));
  }
  for (const s of plan.sizes) {
    const model = modelId.get(`${s.maker}\n${s.model}`);
    const ins = await one("insert into public.model_sizes (model_id, size_label, length_in, weight_oz, target) values ($1, $2, $3, $4, $5) on conflict (model_id, size_label) do nothing returning id", [model, s.size_label, s.length_in, s.weight_oz, s.target]);
    if (ins) added.sizes++;
    sizeId.set(`${s.maker}\n${s.model}\n${s.size_label}`, await idOf(ins, "select id from public.model_sizes where model_id = $1 and size_label = $2", [model, s.size_label]));
  }
  for (const p of plan.patterns) {
    let family: string | null = null;
    if (p.family) {
      family = await idOf(await one("insert into public.pattern_families (name) values ($1) on conflict (name) do nothing returning id", [p.family]),
        "select id from public.pattern_families where name = $1", [p.family]);
    }
    // The pattern's base color is the file's: a proposed one waits for the owner, an approved one is the review.
    // A pattern the file gives no base color is left as it is, so a color set elsewhere is never wiped.
    const row = (await q.query(
      `insert into public.patterns (canonical_name, family_id, base_color, secondary_color, marking, review_status)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (canonical_name) do update set base_color = excluded.base_color, secondary_color = excluded.secondary_color,
         marking = excluded.marking, review_status = excluded.review_status
       where excluded.base_color is not null
         and (patterns.base_color, patterns.secondary_color, patterns.marking, patterns.review_status)
           is distinct from (excluded.base_color, excluded.secondary_color, excluded.marking, excluded.review_status)
       returning id, (xmax = 0) as inserted`,
      [p.canonical_name, family, p.base_color, p.secondary_color, p.marking, p.review_status])).rows[0] as { id: string; inserted: boolean } | undefined;
    if (row?.inserted) added.patterns++; else if (row) changed.patterns++;
    patternId.set(p.canonical_name, await idOf(row, "select id from public.patterns where canonical_name = $1", [p.canonical_name]));
  }
  for (const a of plan.aliases) {
    const ins = await one("insert into public.pattern_aliases (pattern_id, alias) values ($1, $2) on conflict do nothing returning id", [patternId.get(a.pattern), a.alias]);
    if (ins) added.aliases++;
  }
  const colorwayId = new Map<string, string>();
  for (const c of plan.colorways) {
    const model = modelId.get(`${c.maker}\n${c.model}`);
    const ins = await one(
      `insert into public.colorways (model_id, pattern_id, maker_color_name, finish_types, finish_strength, back, blade_color, tape, base_color_override, edition, discontinued, source_url, last_checked, parse_status, exclusive_to)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) on conflict (model_id, maker_color_name) do nothing returning id`,
      [model, c.pattern ? patternId.get(c.pattern) : null, c.maker_color_name, c.finish_types, c.finish_strength, c.back, c.blade_color, c.tape, c.base_color_override, c.edition, c.discontinued, c.source_url, c.last_checked, c.parse_status, c.exclusive_to]);
    if (ins) added.colorways++;
    const id = await idOf(ins,
      `update public.colorways set discontinued = $3, source_url = coalesce($4, source_url), last_checked = coalesce($5, last_checked)
       where model_id = $1 and maker_color_name = $2 returning id`, [model, c.maker_color_name, c.discontinued, c.source_url, c.last_checked]);
    colorwayId.set(`${c.maker}\n${c.model}\n${c.maker_color_name}`, id);
    // A color the file moves to another pattern follows it, so it takes that pattern's base color.
    if (!ins && c.pattern && await one("update public.colorways set pattern_id = $2 where id = $1 and pattern_id is distinct from $2 returning id", [id, patternId.get(c.pattern)])) changed.colorways++;
  }
  for (const s of plan.skus) {
    const ins = await one("insert into public.skus (colorway_id, model_size_id, maker_code, shop_url) values ($1, $2, $3, $4) on conflict (colorway_id, model_size_id) do nothing returning id",
      [colorwayId.get(`${s.maker}\n${s.model}\n${s.colorway}`), sizeId.get(`${s.maker}\n${s.model}\n${s.size}`), s.maker_code, s.shop_url]);
    if (ins) added.skus++;
  }
  // How stores write these makers' names, for price matching (docs/PRICES.md, B1).
  await seedBrandAliases(q);
  return { added, changed };
}

export interface SizedPhoto { width: number; height: number; files: { px: (typeof PHOTO_SIZES)[number]; bytes: Buffer }[] }

/** One picture in three sizes, by its long edge, as WebP. A small original is never blown up. */
export async function sizePhoto(bytes: Uint8Array): Promise<SizedPhoto> {
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new Error("the file is larger than 20 MB");
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try { meta = await sharp(bytes).metadata(); } catch { throw new Error("it is not a picture this job can read"); }
  if (!meta.format || !PHOTO_FORMATS.includes(meta.format) || !meta.width || !meta.height) throw new Error("it is not a JPEG, PNG, WebP, AVIF or GIF picture");
  const turned = (meta.orientation ?? 1) >= 5;
  const files = [];
  for (const px of PHOTO_SIZES) {
    files.push({ px, bytes: await sharp(bytes).rotate().resize(px, px, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer() });
  }
  return { width: turned ? meta.height : meta.width, height: turned ? meta.width : meta.height, files };
}

/** Storage itself said no. Every later photo would get the same answer, so the job stops asking. */
export class PhotoStoreError extends Error {}
export interface PhotoStore { put(path: string, bytes: Uint8Array, contentType: string): Promise<void> }
/**
 * The headers Supabase storage wants for a key. A legacy service_role key is a JWT and goes in
 * both. A new secret key (sb_secret_...) is not a JWT: it goes in `apikey` alone, and the
 * gateway supplies the token. Sent as a bearer it is refused with "Invalid Compact JWS".
 */
export function storageAuth(key: string): { apikey: string; bearer?: string } {
  return key.startsWith("sb_") ? { apikey: key } : { apikey: key, bearer: key };
}

export type StorageKeyKind = "secret" | "service_role" | "publishable" | "anon" | "unknown";
/** What sort of key this is, from its shape alone. Says nothing that would help anyone guess it. */
export function storageKeyKind(key: string): StorageKeyKind {
  if (key.startsWith("sb_secret_")) return "secret";
  if (key.startsWith("sb_publishable_")) return "publishable";
  const parts = key.split(".");
  if (parts.length === 3 && key.startsWith("eyJ")) {
    try {
      const role = (JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as { role?: string }).role;
      if (role === "service_role") return "service_role";
      if (role === "anon") return "anon";
    } catch { /* not a token after all */ }
  }
  return "unknown";
}
/** Why a key cannot store photos, in words for the owner; null when it can. */
export function storageKeyProblem(key: string): string | null {
  switch (storageKeyKind(key)) {
    case "secret": case "service_role": return null;
    case "publishable": return "SUPABASE_SERVICE_ROLE_KEY holds a publishable key (it starts sb_publishable_). That key can read but not write. Use a secret key (sb_secret_...) or the legacy service_role key.";
    case "anon": return "SUPABASE_SERVICE_ROLE_KEY holds the anon key. That key can read but not write. Use the service_role key, or a secret key (sb_secret_...).";
    default: return `SUPABASE_SERVICE_ROLE_KEY is not a Supabase API key: it is ${key.length} characters and starts with neither sb_secret_ nor eyJ. It may be the JWT secret, the database password, or a key copied only in part. Use a secret key (sb_secret_...) or the legacy service_role key from Project Settings, API Keys.`;
  }
}

export interface PhotoDeps {
  store: PhotoStore;
  /** Fetches one photo link from the file. */
  download(url: string, key: string): Promise<Uint8Array>;
  /** Reads one of the owner's own photos, by its path beside the catalog file. */
  readFile(path: string): Promise<Uint8Array>;
}
export interface PhotoResult { stored: number; /** Of those stored, how many came from the larger link. */ larger: number; already: number; /** Left alone because storage refused an earlier photo. */ not_tried: number; failed: { photo: string; why: string }[] }

/**
 * Stores each photo in the plan that is not stored yet. A photo already on file, by where it is
 * kept or by its link, is not fetched again. One photo failing does not stop the rest.
 */
export async function seedPhotos(q: Queryable, plan: CatalogPlan, deps: PhotoDeps): Promise<PhotoResult> {
  if (plan.problems.length || !plan.approved) throw new Error("The catalog file is not ready: it has problems or is not approved. No photo was fetched.");
  const out: PhotoResult = { stored: 0, larger: 0, already: 0, not_tried: 0, failed: [] };
  for (const [at, p] of plan.photos.entries()) {
    const name = `${p.maker}, ${p.model}${p.colorway ? `, ${p.colorway}` : ""}`;
    try {
      const have = await q.query("select 1 from public.lure_photos where storage_path = $1 or ($2::text is not null and source_url = $2)", [p.storage_path, p.url]);
      if (have.rowCount) { out.already++; continue; }
      const ids = (await q.query(
        `select m.id as model_id, c.id as colorway_id from public.models m join public.makers k on k.id = m.maker_id
         left join public.colorways c on c.model_id = m.id and c.maker_color_name = $3
         where k.name = $1 and m.name = $2`, [p.maker, p.model, p.colorway])).rows[0];
      if (!ids || (p.colorway && !ids.colorway_id)) throw new Error("its lure is not in the catalog yet");
      // The larger copy is tried once. Anything wrong with it, and the link as given is used.
      let sized: SizedPhoto | null = null;
      if (p.larger_url) sized = await deps.download(p.larger_url, `${p.storage_path}.larger`).then(sizePhoto).catch(() => null);
      const fromLarger = sized !== null;
      sized ??= await sizePhoto(p.url ? await deps.download(p.url, p.storage_path) : await deps.readFile(p.file!));
      for (const f of sized.files) await deps.store.put(`${p.storage_path}/${f.px}.webp`, f.bytes, "image/webp");
      // The row is written last, so a photo is on file only once all three sizes are stored.
      await q.query(
        `insert into public.lure_photos (colorway_id, model_id, storage_path, source_type, source_url, credit, rights_status, width, height, is_primary)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9,
           $1::uuid is not null and not exists (select 1 from public.lure_photos where colorway_id = $1 and is_primary))`,
        [p.colorway ? ids.colorway_id : null, p.colorway ? null : ids.model_id, p.storage_path, p.source_type, p.url, p.credit, p.rights_status, sized.width, sized.height]);
      out.stored++;
      if (fromLarger) out.larger++;
    } catch (err) {
      out.failed.push({ photo: name, why: err instanceof Error ? err.message : String(err) });
      // Storage refusing is not about this photo. Stop, so the photo sites are not asked again for nothing.
      if (err instanceof PhotoStoreError) { out.not_tried = plan.photos.length - at - 1; break; }
    }
  }
  return out;
}
