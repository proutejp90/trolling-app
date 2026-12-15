// Cuts a fresh `FIXTURES=record:prices` recording down to what the tests need (fixtures/README.md, `prices`).
//   node scripts/trim-price-fixtures.mjs
// A store's product list runs to megabytes. This keeps a handful of products from each list, chosen by rule so
// the parser's cases stay covered, drops their descriptions and pictures, and cuts other long pages short.
// It then writes each passing store's first page under the sync job's own names, with an empty second page.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "fixtures", "prices", "prices");
const TROLLING = /troll|spoon|flasher|dodger|meat rig|\bfly\b|flies|\bplug|stinger|moonshine|spin doctor/i;
const PACK = /\d\s*-?\s*(pack|pk)\b/i;
const MAX_VARIANTS = 6;

const files = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p]; });
const text = (p) => `${p.title} ${p.product_type} ${(Array.isArray(p.tags) ? p.tags : [p.tags]).join(" ")}`;

/** Up to seven products: trolling ones with several variants, one with a single variant, a pack, a sale, and one that is not trolling tackle. */
function pick(products) {
  const trolling = products.filter((p) => TROLLING.test(text(p)));
  const chosen = [
    ...trolling.filter((p) => p.variants.length > 1).slice(0, 2),
    ...trolling.filter((p) => p.variants.length === 1).slice(0, 1),
    ...trolling.filter((p) => PACK.test(p.title) || p.variants.some((v) => PACK.test(v.title))).slice(0, 1),
    ...products.filter((p) => p.variants.some((v) => Number(v.compare_at_price) > Number(v.price))).slice(0, 1),
    ...products.filter((p) => p.variants.some((v) => v.sku === null || v.sku === "")).slice(0, 1),
    ...products.filter((p) => !TROLLING.test(text(p))).slice(0, 1),
  ];
  return [...new Set(chosen)].map((p) => ({ ...p, body_html: "", images: [], variants: p.variants.slice(0, MAX_VARIANTS).map((v) => ({ ...v, featured_image: null })) }));
}

let cut = 0;
for (const path of files(join(root, "probe"))) {
  const fixture = JSON.parse(readFileSync(path, "utf8"));
  let products = null;
  try { const parsed = JSON.parse(fixture.body); if (Array.isArray(parsed?.products)) products = parsed.products; } catch { /* a page, not a product list */ }
  if (products && products.length > 7) fixture.body = JSON.stringify({ products: pick(products) });
  // Only a web page is cut short. robots.txt and meta.json are read by the probe and stay whole.
  else if (!products && /^\s*</.test(fixture.body) && fixture.body.length > 600) fixture.body = `${fixture.body.slice(0, 600)}\n<!-- cut short for the fixture -->`;
  else continue;
  writeFileSync(path, JSON.stringify(fixture, null, 1));
  cut++;
}

// The sync job's pages, made from the probe's recording: page 1 is the cut-down list, page 2 the empty list that ends a pass.
let stores = 0;
for (const domain of readdirSync(join(root, "probe"))) {
  const sample = join(root, "probe", domain, "products.json_limit_250.json");
  if (!existsSync(sample)) continue;
  const fixture = JSON.parse(readFileSync(sample, "utf8"));
  const dir = join(root, "sync", domain);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "products-p1.json"), JSON.stringify({ ...fixture, url: `https://${domain}/products.json?limit=250&page=1`, note: "made from the probe's recording by scripts/trim-price-fixtures.mjs" }, null, 1));
  writeFileSync(join(dir, "products-p2.json"), JSON.stringify({ url: `https://${domain}/products.json?limit=250&page=2`, note: "assembled: the empty page that ends a store's list", status: 200, body: JSON.stringify({ products: [] }), headers: {} }, null, 1));
  // robots.txt as the probe recorded it, with the hop to the store's www name where it sent one.
  const robots = join(root, "probe", domain, "robots.txt.json"), wwwRobots = join(root, "probe", `www.${domain}`, "robots.txt.json");
  if (existsSync(robots)) writeFileSync(join(dir, "robots.json"), readFileSync(robots));
  if (existsSync(wwwRobots)) writeFileSync(join(dir, "robots-r1.json"), readFileSync(wwwRobots));
  stores++;
}
console.log(`cut ${cut} files; wrote sync pages for ${stores} stores`);
