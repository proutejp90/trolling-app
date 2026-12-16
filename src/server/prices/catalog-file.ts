/**
 * The owner's catalog file as the matcher's entries, with made-up ids, for the matching evals and tests
 * (docs/PRICES.md, B2). The app itself reads the catalog from Postgres (match-run.ts); this reads no database.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CatalogEntry } from "./match";
import type { Brand } from "./normalize";

interface FileCatalog { makers: Array<{ name: string; models: Array<{ name: string; lure_type: string; sizes: Array<{ label: string; length_in?: number }>; colorways: Array<{ name: string }> }> }> }

/** An id a person can read in a label file: "Dreamweaver | Spin Doctor | 8 in | Two Face". */
export const entryId = (e: Pick<CatalogEntry, "brand" | "model" | "size_label" | "finish">) => [e.brand, e.model, e.size_label || "one size", e.finish].join(" | ");

export function catalogFromFile(path = join(process.cwd(), "seed/catalog/catalog.json"), aliases: Record<string, string[]> = {}): { catalog: CatalogEntry[]; brands: Brand[] } {
  const file = JSON.parse(readFileSync(path, "utf8")) as FileCatalog;
  const catalog: CatalogEntry[] = [], brands: Brand[] = [];
  for (const maker of file.makers) {
    if (maker.name === "Generic") continue;
    brands.push({ id: maker.name, name: maker.name, aliases: aliases[maker.name] ?? [] });
    for (const model of maker.models) {
      const sizes = model.sizes.length ? model.sizes : [{ label: "" }];
      for (const size of sizes) for (const c of model.colorways) {
        const e = { maker_id: maker.name, brand: maker.name, model: model.name, lure_type: model.lure_type, size_label: size.label, length_in: size.length_in ?? null, sizes: sizes.length, finish: c.name, aliases: [] as string[] };
        catalog.push({ ...e, colorway_id: [maker.name, model.name, c.name].join(" | "), model_size_id: [maker.name, model.name, size.label].join(" | ") });
      }
    }
  }
  return { catalog, brands };
}
