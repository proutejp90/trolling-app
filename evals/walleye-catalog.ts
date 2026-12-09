/** A small walleye tackle box for the evals and the rule cases: three crankbait bodies, a harness and a spoon. */
import type { Catalog, CatalogLure } from "@recommender/engine";

const COLORS: [string, string][] = [["Blue Chrome", "blue"], ["Firetiger", "chartreuse"], ["Chrome", "silver"], ["Black Gold", "black"], ["Pearl", "white"]];
const lure = (lure_type: CatalogLure["lure_type"], name: string, body_style: string | null, colors = COLORS): CatalogLure => ({
  id: name, lure_type, name, is_house_brand: false, size_in: 4, body_style, is_placeholder: false, speed_min_mph: null, speed_max_mph: null, active: true,
  finishes: colors.map(([n, c]) => ({ id: `${name}/${n}`, name: n, base_color: c, color_family: c, finish_types: ["paint"], pattern: null, active: true })),
});
export const walleyeCatalog: Catalog = { lures: [
  lure("crankbait", "Deep Diver", "deep_diver"), lure("crankbait", "Stick", "stickbait"), lure("crankbait", "Shad", "shad"),
  lure("crawler_harness", "Colorado harness", null, [["Watermelon", "green"], ["Purple Black", "purple"], ["Red", "red"]]), lure("spoon", "Walleye Spoon", "flutter"),
] };
