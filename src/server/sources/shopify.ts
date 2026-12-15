/**
 * A Shopify store's public product list (`/products.json`), read into listings: one per variant
 * (docs/PRICES.md, A3). Pure parsing. The price job (src/server/jobs/prices.ts) does the fetching.
 *
 * Everything here is a third party's text. It is kept as data and nothing in it is acted on.
 */
import { z } from "zod";

export interface StoreListing {
  external_product_id: string;
  external_variant_id: string;
  url: string;
  vendor: string | null;
  product_title: string;
  variant_title: string | null;
  sku: string | null;
  product_type: string | null;
  tags: string[];
  /** In the store's currency, as received. */
  price: number;
  compare_at_price: number | null;
  available: boolean;
  pack_qty: number;
}

const id = z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]).transform(String);
const text = z.string().trim().min(1).max(500);
const money = z.union([z.string().regex(/^\d+(\.\d+)?$/), z.number().nonnegative()]).transform(Number).refine((n) => n < 1_000_000);
const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

const variantSchema = z.object({
  id,
  title: z.preprocess(blankToNull, text.nullish()),
  sku: z.preprocess(blankToNull, z.string().trim().max(200).nullish()),
  price: money,
  compare_at_price: z.preprocess(blankToNull, money.nullish()),
  available: z.boolean(),
});
const productSchema = z.object({
  id,
  // The handle goes into a link, so it has to look like one.
  handle: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/i).max(255),
  title: text,
  vendor: z.preprocess(blankToNull, z.string().trim().max(200).nullish()),
  product_type: z.preprocess(blankToNull, z.string().trim().max(200).nullish()),
  tags: z.union([z.array(z.string()), z.string()]).nullish(),
  variants: z.array(z.unknown()),
});

/** How many lures one listing sells: "2 pack", "3-pack", "6pk", "3Pack". The variant's wording wins over the product's. */
export function packQty(productTitle: string, variantTitle: string | null): number {
  for (const s of [variantTitle, productTitle]) {
    const m = s ? /(?<![\d./])(\d{1,3})\s*-?\s*(?:packs?|pks?)\b/i.exec(s) : null;
    if (m) { const n = Number(m[1]); if (n >= 1 && n <= 500) return n; }
  }
  return 1;
}

const tagList = (tags: string[] | string | null | undefined): string[] =>
  (Array.isArray(tags) ? tags : (tags ?? "").split(",")).map((t) => t.trim()).filter(Boolean).slice(0, 100);

/**
 * One page of a store's product list. Null when the page is not a product list at all. A product or variant
 * that cannot be read is counted in `skipped` and left out; the rest of the page is kept.
 */
export function parseProductsPage(body: string, domain: string): { products: number; listings: StoreListing[]; skipped: number } | null {
  let raw: unknown;
  try { raw = JSON.parse(body); } catch { return null; }
  const products = (raw as { products?: unknown } | null)?.products;
  if (!Array.isArray(products)) return null;
  const listings: StoreListing[] = [];
  let skipped = 0;
  for (const p of products) {
    const product = productSchema.safeParse(p);
    if (!product.success) { skipped++; continue; }
    const d = product.data;
    for (const v of d.variants) {
      const variant = variantSchema.safeParse(v);
      if (!variant.success) { skipped++; continue; }
      const x = variant.data;
      const variantTitle = x.title && x.title !== "Default Title" ? x.title : null;
      listings.push({
        external_product_id: d.id, external_variant_id: x.id,
        url: `https://${domain}/products/${d.handle}?variant=${x.id}`,
        vendor: d.vendor ?? null, product_title: d.title, variant_title: variantTitle, sku: x.sku ?? null,
        product_type: d.product_type ?? null, tags: tagList(d.tags),
        price: x.price, compare_at_price: x.compare_at_price ? x.compare_at_price : null,
        available: x.available, pack_qty: packQty(d.title, variantTitle),
      });
    }
  }
  return { products: products.length, listings, skipped };
}
