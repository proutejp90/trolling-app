/** The words on Shop this setup (docs/PRICES.md, C2), and its address from a setup. Pure: shared by the screens and tests. */

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sat, Dec 19 · 2 lures, 2 of each". A day not in YYYY-MM-DD form is left out. */
export function shopSubtitle(day: string | null, count: { lures: number; each: number | null }): string {
  const parts: string[] = [];
  if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const d = new Date(`${day}T12:00:00Z`);
    if (!Number.isNaN(d.getTime())) parts.push(`${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`);
  }
  parts.push(`${count.lures} ${count.lures === 1 ? "lure" : "lures"}${count.each && count.each > 1 ? `, ${count.each} of ${count.lures === 1 ? "it" : "each"}` : ""}`);
  return parts.join(" · ");
}

export const SHOP_COPY = {
  error: "Couldn't load prices.",
  noStores: "No stores tracked for this lure yet.",
  outOfStock: "Out of stock at tracked stores",
  empty: "None of these lures are in the catalog any more.",
  tracking: (first: string | null) => (first ? `Tracking started ${first}. History builds from here.` : "No price history yet."),
  fine: (each: number | null) =>
    `Each lure is bought at its own store. ${each && each > 1 ? `Prices are for ${each} and don't` : "Prices don't"} include shipping. Prices are checked several times a day; confirm at the store. Stores open in a new tab.`,
};

export interface ShopLine { size: string; colorway: string; qty: number }

/**
 * The lures to shop from Run this today's rows: each kind of lure's top colour, in the number of lines the spread
 * runs it on. A row's count is its lines (spreadRows in home-top.ts).
 */
export function shopLines(rows: { count: number; name: string; first: { lure_id: string; finish_id: string } }[]): ShopLine[] {
  return rows.map((r) => ({ size: r.first.lure_id, colorway: r.first.finish_id, qty: Math.max(1, r.count) }));
}

/** "Plug and meat rig · 2 of each": the planning row's summary. */
export function shopRowSummary(rows: { name: string; count: number }[]): string {
  const names = rows.map((r, i) => (i === 0 ? r.name : r.name.toLowerCase()));
  const list = names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const each = shopEach(rows.map((r) => ({ qty: r.count })));
  return `${list}${each && each > 1 ? ` · ${each} of ${rows.length === 1 ? "it" : "each"}` : ""}`;
}

/** "?i=size.colour.count,...&d=day" for the page. */
export const shopHref = (lines: ShopLine[], day?: string | null) =>
  `/shop?i=${lines.map((x) => `${x.size}.${x.colorway}.${x.qty}`).join(",")}${day ? `&d=${day}` : ""}`;

/** The count the subtitle and fine print say: one number when every lure is bought in the same number, else null. */
export const shopEach = (lines: { qty: number }[]): number | null => (lines.length && lines.every((l) => l.qty === lines[0]!.qty) ? lines[0]!.qty : null);

/**
 * The lures to shop from a trip that ended: what was on each line at the end (or last), one per line. A lure the
 * angler typed in, with no catalog entry, can't be priced and is left out.
 */
export function tripShopLines(lines: { off?: boolean; current: { lure_id: string | null; finish_id: string | null } | null; last: { lure_id: string | null; finish_id: string | null } | null }[]): ShopLine[] {
  const out: ShopLine[] = [];
  for (const l of lines) {
    const s = l.current ?? l.last;
    if (!s?.lure_id || !s.finish_id) continue;
    const had = out.find((x) => x.size === s.lure_id && x.colorway === s.finish_id);
    if (had) had.qty++; else out.push({ size: s.lure_id, colorway: s.finish_id, qty: 1 });
  }
  return out.slice(0, 8);
}
