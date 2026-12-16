/**
 * Records real listings for the matching evals (docs/PRICES.md, B2): reads up to PAGES pages of each passing
 * store's product list, live, as the price robot, and keeps the products whose vendor or title names a maker in
 * the catalog file. Run once by hand; what it writes (fixtures/prices/evals/<domain>.json) is committed.
 *   npx tsx scripts/record-price-evals.mts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fetchText } from "../src/server/fetcher";
import { USER_AGENT } from "../src/server/prices/probe";
import { priceStores } from "../seed/price-stores";

const PAGES = Number(process.env.PAGES ?? 12);
const root = join(import.meta.dirname, "..");
const catalog = JSON.parse(readFileSync(join(root, "seed/catalog/catalog.json"), "utf8")) as { makers: Array<{ name: string; models: Array<{ name: string }> }> };
const words = [...catalog.makers.filter((m) => m.name !== "Generic").map((m) => m.name.replace(/ (Lures|Tackle|Bait)$/i, "")), "Spin Doctor", "Silver Streak", "Stinger", "Mag Lip", "Reef Runner", "J-Plug", "Wally Diver"].map((w) => w.toLowerCase());
const out = join(root, "fixtures/prices/evals");
mkdirSync(out, { recursive: true });

for (const store of priceStores) {
  const kept: unknown[] = [];
  let read = 0;
  for (let page = 1; page <= PAGES; page++) {
    const url = `https://${store.domain}/products.json?limit=250&page=${page}`;
    const got = await fetchText(url, { key: `evals-raw/${store.domain}/p${page}`, timeoutMs: 20_000, retries: 0, anyStatus: true, redirect: "manual", headers: { "User-Agent": USER_AGENT } });
    if (got.status !== 200) { console.log(`${store.domain}: HTTP ${got.status} on page ${page}; stopping`); break; }
    const products = (JSON.parse(got.body) as { products: Array<Record<string, unknown>> }).products;
    if (!products.length) break;
    read += products.length;
    for (const p of products) {
      const text = `${String(p.vendor)} ${String(p.title)}`.toLowerCase();
      if (words.some((w) => text.includes(w))) kept.push({ ...p, body_html: "", images: [], image: undefined, options: undefined, variants: (p.variants as Array<Record<string, unknown>>).map((v) => ({ ...v, featured_image: null })) });
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  writeFileSync(join(out, `${store.domain}.json`), JSON.stringify({ recorded_at: new Date().toISOString(), domain: store.domain, note: `products naming a catalog maker, from the first ${PAGES} pages`, products: kept }, null, 1));
  console.log(`${store.domain}: read ${read} products, kept ${kept.length}`);
}
