/**
 * The price job's stores: the rows of data/store-probe-results.csv that passed the probe (docs/PRICES.md, A2).
 * A Canadian store starts paused and not shipping to the US, until the owner confirms it ships and sets its
 * exchange rate. A store already in the table is left alone, so the owner's edits survive a re-seed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "../src/server/prices/probe";

export interface PriceStoreSeed { name: string; domain: string; currency: "USD" | "CAD"; ships_to_us: boolean; status: "active" | "paused" }

/** The owner's list adds a town or a second name in brackets; the store's name on screen is the part before it. */
const shown = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;

export function priceStoresFrom(csv: string): PriceStoreSeed[] {
  const [head, ...rows] = parseCsv(csv);
  const at = (c: string) => (head ?? []).indexOf(c);
  const name = at("name"), domain = at("domain"), result = at("result"), currency = at("currency");
  return rows.filter((r) => r[result] === "pass" && r[domain]).map((r) => {
    const cad = r[currency] === "CAD";
    return { name: shown(r[name] ?? ""), domain: r[domain]!, currency: cad ? "CAD" as const : "USD" as const, ships_to_us: !cad, status: cad ? "paused" as const : "active" as const };
  });
}

export const priceStores: PriceStoreSeed[] = priceStoresFrom(readFileSync(join(import.meta.dirname, "..", "data", "store-probe-results.csv"), "utf8"));
