/**
 * Splits a maker's color name into parts the rules can read. It fills in what the words state
 * and leaves the rest for a person to review. It never guesses a base color from a pattern
 * name: "Bloody Nose" says nothing about color, so nothing is claimed.
 *
 * Pure: no network, no database. The words it knows live in color-words.ts.
 */
import { BACKS, BASE_COLORS, EDITIONS, FAMILIES, FINISH_WORDS, HAMMERED_METALS, MARKING_WORDS } from "./color-words";

export type CatalogKind = "spoon" | "plug" | "attractor" | "fly" | "meat_rig" | "crankbait" | "crawler_harness";
export interface KnownPattern { canonical_name: string; aliases: string[] }
export interface ParsedColorName {
  /** The name exactly as the maker prints it. */
  raw: string;
  edition: "standard" | "exclusive" | "custom" | "limited";
  back: (typeof BACKS)[number] | null;
  /** Attractors only: the blade, and the tape on it. */
  blade_color: string | null; tape: string | null; tape_texture: string | null;
  finish_types: string[];
  finish_strength: "standard" | "super" | "double";
  marking: (typeof MARKING_WORDS)[number]["marking"] | null;
  family: string | null;
  /** Set only when a plain color word is in the name. */
  base_color: (typeof BASE_COLORS)[number] | null;
  /** What is left once the finish, marking and plain colors are taken out. */
  pattern_name: string | null;
  /** The canonical name of the known pattern this matches, by name or alias. */
  pattern: string | null;
  parse_status: "parsed" | "needs_review";
}

const fold = (s: string) => s.toLowerCase().replace(/[\s\-_/]+/g, "");
const words = (s: string) => s.split(/[\s-]+/).filter(Boolean);
const byLength = <T extends { words: string }>(list: T[]) => [...list].sort((a, b) => b.words.split(" ").length - a.words.split(" ").length);
const FINISHES = byLength(FINISH_WORDS), MARKINGS = byLength(MARKING_WORDS);

interface Token { text: string; lower: string; used: boolean; keep: boolean }
/** Finds a phrase among the tokens not yet claimed. Returns the index of its first word, or -1. */
function find(tokens: Token[], phrase: string): number {
  const want = phrase.split(" ");
  for (let i = 0; i + want.length <= tokens.length; i++) if (want.every((w, k) => !tokens[i + k]!.used && tokens[i + k]!.lower === w)) return i;
  return -1;
}
const claim = (tokens: Token[], at: number, count: number, keep = false) => { for (let k = 0; k < count; k++) { tokens[at + k]!.used = true; tokens[at + k]!.keep = keep; } };

export function matchPattern(name: string | null, known: KnownPattern[]): string | null {
  if (!name) return null;
  const key = fold(name);
  return known.find((p) => fold(p.canonical_name) === key || p.aliases.some((a) => fold(a) === key))?.canonical_name ?? null;
}

export function parseColorName(raw: string, lureType: CatalogKind, known: KnownPattern[] = []): ParsedColorName {
  const out: ParsedColorName = {
    raw, edition: "standard", back: null, blade_color: null, tape: null, tape_texture: null, finish_types: [], finish_strength: "standard",
    marking: null, family: null, base_color: null, pattern_name: null, pattern: null, parse_status: "needs_review",
  };
  let text = raw.trim();

  // 1. An edition label in front.
  for (const e of EDITIONS) {
    const m = new RegExp(`^${e.prefix}\\s*[-:]?\\s*`, "i").exec(text);
    if (m) { out.edition = e.edition; text = text.slice(m[0].length); break; }
  }
  // 2. A back at the end: "-Gold Back".
  const back = new RegExp(`[\\s-]+(${BACKS.join("|")})\\s+back$`, "i").exec(text);
  if (back) { out.back = back[1]!.toLowerCase() as ParsedColorName["back"]; text = text.slice(0, back.index); }

  // 3. An attractor's name is blade and tape, split on a slash or the first hyphen.
  let bladeText: string | null = null, tapeText: string | null = null;
  if (lureType === "attractor") {
    const cut = text.includes("/") ? text.indexOf("/") : text.indexOf("-");
    if (cut > 0) { bladeText = text.slice(0, cut).trim(); tapeText = text.slice(cut + 1).trim(); }
  }

  const tokens: Token[] = words(text.replace(/\//g, " ")).map((t) => ({ text: t, lower: t.toLowerCase(), used: false, keep: false }));
  const finishes = new Set<string>();

  // A hammered blade named with its metal: the metal is the back.
  for (const metal of HAMMERED_METALS) {
    const at = find(tokens, `${metal} hammered`);
    if (at >= 0) { claim(tokens, at, 2); out.back ??= metal; finishes.add("hammered"); }
  }
  // 4. Finish words, anywhere.
  for (const f of FINISHES) {
    for (let at = find(tokens, f.words); at >= 0; at = find(tokens, f.words)) {
      claim(tokens, at, f.words.split(" ").length, f.keep ?? false);
      if (f.finish) finishes.add(f.finish);
      if (f.strength) out.finish_strength = f.strength;
      if (f.texture) out.tape_texture = f.texture;
    }
  }
  // 5. A marking word.
  for (const m of MARKINGS) {
    const at = find(tokens, m.words);
    if (at >= 0) { claim(tokens, at, m.words.split(" ").length); out.marking ??= m.marking; }
  }
  // 6. A family word. It stays in the pattern's name.
  const familyAt = tokens.findIndex((t) => !t.used && FAMILIES.some((f) => f.toLowerCase() === t.lower));
  if (familyAt >= 0) out.family = FAMILIES.find((f) => f.toLowerCase() === tokens[familyAt]!.lower)!;
  // 7. Plain color words. The first one stated is the base color. A color right in front of the
  //    family word is part of that pattern's name ("Blue Dolphin"), so it stays in the name too.
  tokens.forEach((t, i) => {
    if (t.used || !(BASE_COLORS as readonly string[]).includes(t.lower)) return;
    out.base_color ??= t.lower as ParsedColorName["base_color"];
    t.used = true; t.keep = i + 1 === familyAt;
  });

  out.finish_types = [...finishes];
  // 8. What remains is the pattern name.
  const rest = tokens.filter((t) => !t.used || t.keep).map((t) => t.text).join(" ").trim();
  out.pattern_name = rest || null;

  if (bladeText !== null && tapeText !== null) {
    out.blade_color = bladeText || null;
    // Chrome describes the blade, never the tape.
    out.tape = words(tapeText).filter((w) => w.toLowerCase() !== "chrome").join(" ") || null;
    // The blade may itself be a known pattern, as in "NBK-Mountain Dew Chrome".
    out.pattern = matchPattern(bladeText, known) ?? matchPattern(out.tape, known);
    out.pattern_name = out.pattern ? (matchPattern(bladeText, known) ? bladeText : out.tape) : out.pattern_name;
  } else {
    out.pattern = matchPattern(out.pattern_name, known);
  }
  out.parse_status = out.base_color ? "parsed" : "needs_review";
  return out;
}
