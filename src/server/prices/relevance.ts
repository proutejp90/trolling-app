/**
 * Which of a store's products the price job keeps (docs/PRICES.md, A4): trolling lures and attractors, terminal
 * tackle, and anything by a brand the catalog knows. A tackle shop also sells hats, reels and fly boxes; those
 * are left out, so they are never stored and never reach matching.
 *
 * The words come from the store. They are matched against this list and nothing else is done with them.
 */
const TROLLING = /\btroll(?:ing|er)?\b|\bspoons?\b|\bflashers?\b|\bdodgers?\b|\bmeat\s?rigs?\b|\bcut\s?bait\b|\bplugs?\b|\bspin\s?doctors?\b|\bpaddles?\b/i;
// Terminal tackle has no home in the catalog yet. It is kept, unmatched, for when it does (DECISIONS, Still open).
const TERMINAL = /\bswivels?\b|\bsnaps?\b|\bleaders?\b|\b(?:treble|octopus|siwash)?\s?hooks?\b|\bsinkers?\b|\b(?:downrigger|cannonball|trolling)\s(?:weights?|balls?)\b|\bdivers?\b|\bdipsy\b|\bplaner\sboards?\b|\breleases?\b/i;
// Fly fishing shares the word "fly" with trolling flies. A trolling fly is kept by "trolling", its type or its brand.
const NOT_TACKLE = /\bgift\s?cards?\b|\bfly\s(?:box|line|rod|reel|tying|fishing)\b/i;

export interface Relevant { product_title: string; product_type: string | null; tags: string[]; vendor: string | null }

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** `brands` are brand names in lower case, from the catalog's makers and `brand_aliases`. */
export function isTrollingTackle(item: Relevant, brands: string[] = []): boolean {
  const title = item.product_title, words = `${title} | ${item.product_type ?? ""} | ${item.tags.join(" | ")}`;
  if (NOT_TACKLE.test(title)) return false;
  if (TROLLING.test(words) || TERMINAL.test(`${title} | ${item.product_type ?? ""}`)) return true;
  const vendor = plain(item.vendor ?? ""), start = plain(title);
  return brands.some((b) => { const brand = plain(b); return brand.length >= 4 && (vendor === brand || vendor.startsWith(`${brand} `) || start === brand || start.startsWith(`${brand} `)); });
}
