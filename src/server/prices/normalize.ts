/**
 * Puts a store's wording for a lure into a form that can be compared with the catalog's (docs/PRICES.md, B1).
 * Pure functions. A store's text is data to compare, nothing more.
 *
 * Stores differ: the colour is in the variant title on some and in the product title on others, the vendor is the
 * maker on some and the store itself on others, and a size is "3-3/4", "3.75in", '3 3/4"' or just "Magnum".
 */

/** Lowercase, no marks or punctuation, single spaces. "w/" is "with" and "&" is "and". */
export const fold = (s: string): string =>
  s.toLowerCase().replace(/[®™©]/g, "").replace(/\bw\/\s*/g, " with ").replace(/&/g, " and ").replace(/['’‘`´]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Folded, with the spaces gone too: "Spin Doctor" and "Spindoctor" are one. */
export const squash = (s: string): string => fold(s).replace(/ /g, "");

export type SizeWord = "magnum" | "standard" | "mini" | "jr";
export interface Size { inches: number | null; word: SizeWord | null }
const WORDS: Array<[RegExp, SizeWord]> = [[/\bmag(?:num)?\b\.?/i, "magnum"], [/\b(?:standard|std)\b\.?/i, "standard"], [/\bmini\b/i, "mini"], [/\b(?:jr|junior)\b\.?/i, "jr"]];
const UNIT = String.raw`(?:\s*-?\s*(?:inch(?:es)?|in\b\.?)|\s*(?:"|”|''|’’|″))`;
// A length: 3-3/4 or 3 3/4 (a unit is not needed), or a number or fraction with a unit after it. Never a weight.
const MIXED = new RegExp(String.raw`(?<![\d./#])(\d{1,2})[\s-](\d{1,2})\/(\d{1,2})(?![\d/])${UNIT}?(?!\s*-?\s*(?:oz|ounce|lb|g\b|hook))`, "i");
const PLAIN = new RegExp(String.raw`(?<![\d./#-])(\d{1,2}(?:\.\d{1,3})?)${UNIT}`, "i");

/** The first length in the text as inches, a size word if it has one, and the text with both taken out. */
export function parseSize(text: string): Size & { rest: string } {
  let rest = text, inches: number | null = null, word: SizeWord | null = null;
  const mixed = MIXED.exec(rest);
  if (mixed && Number(mixed[3]) > 0) { inches = Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]); rest = rest.replace(mixed[0], " "); }
  else {
    const plain = PLAIN.exec(rest);
    if (plain) { inches = Number(plain[1]); rest = rest.replace(plain[0], " "); }
  }
  for (const [re, w] of WORDS) if (re.test(rest)) { word ??= w; rest = rest.replace(re, " "); }
  return { inches: inches !== null && inches > 0 && inches < 40 ? inches : null, word, rest };
}

export interface Brand { id: string; name: string; aliases: string[] }
// What makers and stores hang on a name: "Dreamweaver Lure Co.", "Howie's Tackle, LLC."
const TRIM = new Set(["lure", "lures", "co", "company", "tackle", "bait", "baits", "llc", "inc", "fishing", "the"]);
/** A maker's name without its trimmings, squashed: "Moonshine Lures" and "Moonshine Lure Co." are both "moonshine". */
export const brandCore = (name: string): string => {
  const words = fold(name).split(" ").filter(Boolean);
  const kept = words.filter((w) => !TRIM.has(w));
  return (kept.length ? kept : words).join("");
};
/** A maker's name as stores usually say it, without its trimmings: "Moonshine Lures" is "moonshine". */
export const brandWords = (name: string): string => fold(name).split(" ").filter((w) => w && !TRIM.has(w)).join(" ");

/**
 * The catalog makers a listing names. The vendor first, by its core or an alias. Then the title, because on some
 * stores the vendor is the store ("Tangled Tackle Co.") and the maker is the first words of the title, and one
 * title can name two ("Wolverine Tackle Silver Streak"). A maker is found in a title only as its whole name.
 */
export function brandsOf(l: { vendor: string | null; product_title: string }, storeName: string, brands: Brand[]): Brand[] {
  const found = new Map<string, Brand>();
  const vendor = l.vendor && brandCore(l.vendor) !== brandCore(storeName) ? l.vendor : "";
  const vendorCore = vendor ? brandCore(vendor) : "", vendorSquash = squash(vendor);
  const title = ` ${fold(l.product_title)} `, titleSquash = squash(l.product_title);
  for (const b of brands) {
    const core = brandCore(b.name), words = brandWords(b.name);
    if (core.length < 4) continue;
    const names = [core, ...b.aliases.map(squash)];
    if (vendorCore && names.some((n) => n === vendorCore || n === vendorSquash)) { found.set(b.id, b); continue; }
    // In a title the name must stand as whole words ("Stinger" in "PowerStinger" is not Michigan Stinger); a
    // name written without its spaces or hyphens ("Pro Troll", "A-Tom-Mik") counts at the start of the title.
    if (title.includes(` ${words} `) || titleSquash.startsWith(core) || b.aliases.some((a) => title.includes(` ${fold(a)} `))) found.set(b.id, b);
  }
  return [...found.values()];
}

interface Titles { product_title: string; variant_title: string | null }
const variantParts = (v: string | null) => (v ?? "").split(" / ").map((p) => p.trim()).filter(Boolean);

/** A listing's size: what the variant says, and what the product title says where the variant is silent. */
export function listingSize(l: Titles): Size {
  const v = parseSize(l.variant_title ?? ""), t = parseSize(l.product_title);
  return { inches: v.inches ?? t.inches, word: v.word ?? t.word };
}

/**
 * The words that name the colour: the variant title without its size parts, or, when the variant is only a size
 * or there is none, the product title without its size. `drop` is phrases to take out as well: the maker, the
 * model, the kind of lure. Folded.
 */
export function listingFinish(l: Titles, drop: string[] = []): string {
  const fromVariant = variantParts(l.variant_title).map((p) => fold(parseSize(p).rest)).filter(Boolean).join(" ");
  let text = ` ${fromVariant || fold(parseSize(l.product_title).rest)} `;
  // Longest first, so "Moonmaster RV" goes before "Moonmaster". A phrase is also dropped as a plural ("Spin
  // Doctors") and when written as one word ("Spindoctor").
  for (const d of [...new Set(drop.map(fold))].filter(Boolean).sort((a, b) => b.length - a.length)) {
    for (const form of new Set([d, `${d}s`, d.replace(/ /g, ""), `${d.replace(/ /g, "")}s`])) text = text.split(` ${form} `).join(" ");
  }
  return text.replace(/ +/g, " ").trim();
}
