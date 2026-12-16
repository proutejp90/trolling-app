/**
 * How stores write a maker's name when it is not the maker's own spelling (docs/PRICES.md, B1). Seeded into
 * `brand_aliases` by maker name; a maker the catalog does not hold yet is skipped. Lowercase.
 */
export const BRAND_ALIASES: Record<string, string[]> = {
  "Michigan Stinger": ["mistinger", "mi stinger", "stinger spoons"],
  "Cotton Cordell": ["cotton cordel", "cordell"],
  "Dreamweaver": ["dream weaver", "dreamweave", "dw"],
  "Moonshine Lures": ["moonshine lure co"],
  "Pro-Troll": ["protroll", "pro troll"],
  "Howie Tackle": ["howie", "howies", "howie s"],
  "Yakima Bait": ["yakima", "yakima bait company"],
  "A-TOM-MIK": ["atommik", "atomik", "a tom mik"],
  "Wolverine Tackle": ["wolverine"],
  "Bay Rat Lures": ["bay rat"],
  "Bandit Lures": ["bandit"],
};
