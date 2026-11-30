/**
 * Writes the base colors the owner reviews in `seed/catalog/base_colors_proposed.csv` into the
 * catalog file (docs/BASE-COLORS.md). Pure: it reads two inputs and returns the new file.
 *
 * - A shared pattern takes one base color, the same for every maker's version.
 * - A color with no shared pattern gets a pattern of its own, named for its maker and color.
 * - A name that is a marking and not a pattern (Black Ladder) is not kept as a shared pattern:
 *   each color using it gets its own pattern with that marking.
 * - A pattern is approved only when every row for it says the owner has seen it.
 * - A row with no base color gives no pattern a color.
 */
import { parseColorName, type CatalogKind } from "@recommender/engine";

export const BASE_COLORS = ["red", "orange", "yellow", "chartreuse", "green", "blue", "purple", "pink", "white", "black", "silver", "gold", "copper", "brown"] as const;
/** Names that look like shared patterns but are markings, with the marking each one is. */
export const MARKING_NAMES: Record<string, string> = { "Black Ladder": "ladder" };

const EXCLUSIVE = /^exclusive colou?r\s*-\s*/i;
/** A colour's name as the maker prints it: a retailer's "Exclusive Color - " taken off the front. */
export function makerName(name: string): { name: string; exclusive: boolean } {
  return EXCLUSIVE.test(name) ? { name: name.replace(EXCLUSIVE, "").trim(), exclusive: true } : { name: name.trim(), exclusive: false };
}

export interface BaseColorRow {
  maker: string; model: string; maker_color_name: string; shared_pattern: string;
  base_color: string; secondary_color: string; confidence: string; basis: string; note: string;
  /** "yes" once the owner has looked at the row. Optional column. */
  approved: string;
}

/** Reads a CSV with a header row. Handles quoted fields with commas, doubled quotes and line breaks. */
export function parseCsv(text: string): Record<string, string>[] {
  const records: string[][] = [];
  let field = "", record: string[] = [], quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { record.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(field); field = "";
      if (record.some((f) => f !== "")) records.push(record);
      record = [];
    } else field += ch;
  }
  record.push(field);
  if (record.some((f) => f !== "")) records.push(record);
  const [head, ...rest] = records;
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

export function readRows(text: string): BaseColorRow[] {
  return parseCsv(text).map((r) => ({
    maker: r.maker ?? "", model: r.model ?? "", maker_color_name: r.maker_color_name ?? "", shared_pattern: r.shared_pattern ?? "",
    base_color: (r.base_color ?? "").toLowerCase(), secondary_color: (r.secondary_color ?? "").toLowerCase(),
    confidence: r.confidence ?? "", basis: r.basis ?? "", note: r.note ?? "", approved: (r.approved ?? "").toLowerCase(),
  }));
}

interface FilePattern { name: string; base_color?: string; secondary_color?: string; marking?: string; review?: "needs_review" | "approved"; [k: string]: unknown }
interface FileColorway { name: string; pattern?: string; [k: string]: unknown }
interface FileModel { name: string; lure_type: string; colorways?: FileColorway[]; [k: string]: unknown }
interface CatalogFile { patterns?: FilePattern[]; makers: { name: string; models: FileModel[]; [k: string]: unknown }[]; [k: string]: unknown }

export interface MergeResult {
  file: CatalogFile;
  problems: string[];
  /** Things the owner should know that are not errors. */
  notes: string[];
  counts: { shared_patterns: number; own_patterns: number; approved: number; blank: number };
}

const isColor = (c: string) => (BASE_COLORS as readonly string[]).includes(c);
/** The name of the pattern a color with no shared one is given. */
export const ownPatternName = (maker: string, color: string) => `${maker} ${color}`;

/** The most common value, ties going to the one listed first. */
function commonest(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | null = null;
  for (const [v, n] of counts) if (best === null || n > counts.get(best)!) best = v;
  return best;
}

export function mergeBaseColors(input: CatalogFile, rows: BaseColorRow[]): MergeResult {
  const file: CatalogFile = JSON.parse(JSON.stringify(input));
  const problems: string[] = [], notes: string[] = [];
  const counts = { shared_patterns: 0, own_patterns: 0, approved: 0, blank: 0 };
  const where = (r: BaseColorRow) => `${r.maker}, ${r.model}, ${r.maker_color_name}`;

  const colorways = new Map<string, { model: FileModel; colorway: FileColorway }>();
  // A retailer's "Exclusive Color - " may be on the catalog's name or the sheet's, or both: a colour is matched without it.
  const nameKey = (maker: string, model: string, color: string) => `${maker}\n${model}\n${makerName(color).name}`;
  for (const m of file.makers) for (const model of m.models) for (const c of model.colorways ?? []) colorways.set(nameKey(m.name, model.name, c.name), { model, colorway: c });
  const seen = new Set<string>();
  for (const r of rows) {
    const key = nameKey(r.maker, r.model, r.maker_color_name);
    if (!colorways.has(key)) problems.push(`${where(r)} is not in the catalog file.`);
    if (seen.has(key)) problems.push(`${where(r)} is listed twice.`);
    seen.add(key);
    if (r.base_color && !isColor(r.base_color)) problems.push(`${where(r)}: ${r.base_color} is not one of the catalog's base colors.`);
    if (r.secondary_color && !isColor(r.secondary_color)) problems.push(`${where(r)}: ${r.secondary_color} is not one of the catalog's base colors.`);
    if (r.secondary_color && !r.base_color) problems.push(`${where(r)}: a secondary color needs a base color.`);
  }
  for (const key of colorways.keys()) if (!seen.has(key)) notes.push(`${key.replaceAll("\n", ", ")} has no row, so it keeps what it had.`);
  if (problems.length) return { file: input, problems, notes, counts };

  const patterns = (file.patterns ??= []);
  const patternNamed = (name: string) => patterns.find((p) => p.name.toLowerCase() === name.toLowerCase());
  const setColor = (p: FilePattern, group: BaseColorRow[]) => {
    const colored = group.filter((r) => r.base_color);
    if (!colored.length) return;
    p.base_color = colored[0]!.base_color;
    const secondary = commonest(colored.map((r) => r.secondary_color).filter((s) => s && s !== p.base_color));
    if (secondary) p.secondary_color = secondary; else delete p.secondary_color;
    p.review = group.every((r) => r.approved === "yes") ? "approved" : "needs_review";
    if (p.review === "approved") counts.approved++;
  };

  // Shared patterns: one base color each.
  const shared = new Map<string, BaseColorRow[]>();
  for (const r of rows) if (r.shared_pattern && !MARKING_NAMES[r.shared_pattern]) shared.set(r.shared_pattern, [...(shared.get(r.shared_pattern) ?? []), r]);
  for (const [name, group] of shared) {
    const bases = [...new Set(group.map((r) => r.base_color).filter(Boolean))];
    if (bases.length > 1) { problems.push(`The pattern ${name} is given two base colors (${bases.join(" and ")}). One pattern takes one base color.`); continue; }
    const p = patternNamed(name);
    if (!p) { problems.push(`The pattern ${name} is not in the catalog file.`); continue; }
    for (const r of group) {
      const c = colorways.get(nameKey(r.maker, r.model, r.maker_color_name))!.colorway;
      c.pattern = p.name;
      if (!r.base_color && bases.length) notes.push(`${where(r)} has no base color of its own but uses ${name}, so it takes ${bases[0]} from the pattern.`);
    }
    const secondaries = new Set(group.map((r) => r.secondary_color).filter(Boolean));
    if (secondaries.size > 1) notes.push(`${name}: the makers' versions differ in their second color (${[...secondaries].join(", ")}); the pattern keeps ${commonest(group.map((r) => r.secondary_color).filter(Boolean))}.`);
    setColor(p, group);
    if (p.base_color) counts.shared_patterns++;
  }
  if (problems.length) return { file: input, problems, notes, counts };

  // Colors with no shared pattern, and markings that were filed as one, get a pattern of their own.
  for (const r of rows) {
    if (r.shared_pattern && !MARKING_NAMES[r.shared_pattern]) continue;
    const { model, colorway } = colorways.get(nameKey(r.maker, r.model, r.maker_color_name))!;
    if (!r.base_color) {
      counts.blank++;
      if (MARKING_NAMES[r.shared_pattern]) delete colorway.pattern;
      continue;
    }
    const name = ownPatternName(r.maker, makerName(r.maker_color_name).name);
    let p = patternNamed(name);
    if (!p) { p = { name }; patterns.push(p); }
    const marking = MARKING_NAMES[r.shared_pattern] ?? parseColorName(r.maker_color_name, model.lure_type as CatalogKind).marking;
    if (marking) p.marking = marking;
    setColor(p, [r]);
    colorway.pattern = p.name;
    counts.own_patterns++;
  }
  // A marking is not a shared pattern: drop it from the list once no color uses it.
  for (const name of Object.keys(MARKING_NAMES)) {
    const used = [...colorways.values()].some(({ colorway }) => colorway.pattern?.toLowerCase() === name.toLowerCase());
    if (!used) file.patterns = (file.patterns ?? []).filter((p) => p.name.toLowerCase() !== name.toLowerCase());
  }
  return { file, problems, notes, counts };
}
