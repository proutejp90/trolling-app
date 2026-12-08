/** A few walleye lures for database tests: the local catalog has none of its own. Each test file names its own maker. */
import type pg from "pg";
import { applyCatalog, planCatalog } from "../src/server/jobs/catalog-seed";

export const walleyeLures = (maker: string, word: string) => ({
  approved: { by: "Owner", on: "2026-12-08" }, patterns: [],
  makers: [{ name: maker, models: [
    { name: `${word} Deep Crank`, lure_type: "crankbait", body_style: "deep_diver", lip: "deep", max_dive_ft: 27, target: "walleye", sizes: [{ label: "4-3/4 in", length_in: 4.75 }],
      colorways: [{ name: "Purple", base_color: "purple" }, { name: "Firetiger", base_color: "chartreuse" }] },
    { name: `${word} Harness`, lure_type: "crawler_harness", is_generic: true, blade_style: "colorado", blade_size: "#6", hooks: 2, bait: "crawler", sizes: [{ label: "One size" }],
      colorways: [{ name: "Red blade", base_color: "red" }, { name: "Gold blade", base_color: "gold" }] },
  ] }],
});
export async function removeMaker(db: pg.Client, maker: string): Promise<void> {
  await db.query("delete from public.colorways where model_id in (select m.id from public.models m join public.makers k on k.id = m.maker_id where k.name = $1)", [maker]);
  await db.query("delete from public.models where maker_id in (select id from public.makers where name = $1)", [maker]);
  await db.query("delete from public.makers where name = $1", [maker]);
}
export async function addWalleyeLures(db: pg.Client, maker: string, word: string): Promise<void> {
  await removeMaker(db, maker);
  await applyCatalog(db, planCatalog(walleyeLures(maker, word) as never));
}
