/**
 * A species' square colour (docs/HOME-REFINE.md, section 6): one Waterline addition per species, set in
 * src/styles/waterline-additions.css. A square always sits beside its name; in Red light they are all one red.
 */
const FISH_VAR: Record<string, string> = {
  chinook: "--fish-chinook", coho: "--fish-coho", steelhead: "--fish-steelhead", "brown trout": "--fish-brown-trout", brown_trout: "--fish-brown-trout",
  "lake trout": "--fish-lake-trout", lake_trout: "--fish-lake-trout",
};
/** The CSS colour for a species named in words ("Brown trout") or by key ("brown_trout"). Null when it has none. */
export function fishColor(name: string): string | null {
  const v = FISH_VAR[name.toLowerCase()];
  return v ? `var(${v})` : null;
}
