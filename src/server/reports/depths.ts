/**
 * A plain reader for the depths in a DNR report paragraph (docs/CATCHES-DNR.md, 1). It backs up the model's extraction: a
 * depth the model left blank is filled from the text, and nothing the model gave is ever replaced.
 *
 * It only reads the common phrasings ("30 to 80 feet down", "the top 50 feet of the water column", "in 60 to 180 feet of
 * water") and gives up when a paragraph has more than one range of a kind, since it can't tell which range goes with which fish.
 */

export type Range = { min: number; max: number };
export type ReadDepths = { water: Range | null; lure: Range | null };

const NUM = String.raw`(\d{1,3})`;
const DASH = String.raw`\s*(?:to|-|–|—)\s*`;
const FEET = String.raw`\s*(?:feet|foot|ft\.?)`;

const LURE: RegExp[] = [
  new RegExp(String.raw`${NUM}${DASH}${NUM}${FEET}\s+(?:down|deep|below the surface)\b`, "gi"),
  new RegExp(String.raw`\bdown\s+${NUM}${DASH}${NUM}${FEET}`, "gi"),
  new RegExp(String.raw`(?<![\d\s-]to\s)(?<!\d\s?)\b${NUM}${FEET}\s+down\b`, "gi"),
];
const TOP = new RegExp(String.raw`\btop\s+${NUM}${FEET}`, "gi");
const WATER: RegExp[] = [
  new RegExp(String.raw`\bin\s+${NUM}${DASH}${NUM}${FEET}\s+of\s+water\b`, "gi"),
  new RegExp(String.raw`\bin\s+${NUM}${FEET}\s+of\s+water\b`, "gi"),
];

const ok = (n: number) => Number.isFinite(n) && n >= 0 && n <= 400;

function collect(text: string, patterns: RegExp[]): Range[] {
  const found: Range[] = [];
  const taken: [number, number][] = [];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const start = m.index ?? 0, end = start + m[0].length;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      const a = Number(m[1]), b = m[2] !== undefined ? Number(m[2]) : a;
      if (!ok(a) || !ok(b)) continue;
      taken.push([start, end]);
      found.push({ min: Math.min(a, b), max: Math.max(a, b) });
    }
  }
  return found;
}

/** One distinct range, or null when there is none or more than one. */
function single(ranges: Range[]): Range | null {
  const distinct = ranges.filter((r, i) => ranges.findIndex((x) => x.min === r.min && x.max === r.max) === i);
  return distinct.length === 1 ? distinct[0]! : null;
}

export function readDepths(paragraph: string): ReadDepths {
  const text = paragraph.replace(/\s+/g, " ");
  const lure = collect(text, LURE);
  for (const m of text.matchAll(TOP)) { const n = Number(m[1]); if (ok(n)) lure.push({ min: 0, max: n }); }
  return { water: single(collect(text, WATER)), lure: single(lure) };
}

type DepthFields = {
  water_depth_min_ft: number | null; water_depth_max_ft: number | null;
  lure_depth_min_ft: number | null; lure_depth_max_ft: number | null;
  fished_from?: string | null;
};

/**
 * Fills a row's blank depths from its paragraph. Only for boat rows (pier anglers don't run lures down), only when the
 * paragraph is unambiguous for both kinds, and never over a depth the row already has.
 */
export function fillDepths<T extends DepthFields>(row: T, paragraph: string): T {
  if (row.fished_from && row.fished_from !== "boat") return row;
  const text = paragraph.replace(/\s+/g, " ");
  // Two ranges of either kind means two spots or two ways of fishing: leave the row as the model gave it.
  const waters = collect(text, WATER), lures = collect(text, LURE);
  for (const m of text.matchAll(TOP)) { const n = Number(m[1]); if (ok(n)) lures.push({ min: 0, max: n }); }
  const d = { water: single(waters), lure: single(lures) };
  if ((waters.length && !d.water) || (lures.length && !d.lure)) return row;
  const out = { ...row };
  if (d.water && out.water_depth_min_ft === null && out.water_depth_max_ft === null) { out.water_depth_min_ft = d.water.min; out.water_depth_max_ft = d.water.max; }
  if (d.lure && out.lure_depth_min_ft === null && out.lure_depth_max_ft === null) { out.lure_depth_min_ft = d.lure.min; out.lure_depth_max_ft = d.lure.max; }
  return out;
}

const hasDepth = (r: DepthFields) => [r.water_depth_min_ft, r.water_depth_max_ft, r.lure_depth_min_ft, r.lure_depth_max_ft].some((v) => v !== null);

/**
 * Fills the rows read from one paragraph. When another boat row from the same paragraph already has depths, those depths
 * belong to that fish ("Chinook ran in the top 100 feet; lake trout picked up offshore"), so the blank rows stay blank.
 */
export function fillRowDepths<T extends DepthFields>(rows: T[], paragraph: string): T[] {
  const boat = rows.filter((r) => !r.fished_from || r.fished_from === "boat");
  if (boat.some(hasDepth) && boat.some((r) => !hasDepth(r))) return rows;
  return rows.map((r) => fillDepths(r, paragraph));
}
