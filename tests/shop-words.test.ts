/** The words and addresses of Shop this setup (docs/PRICES.md, C2). */
import { describe, expect, it } from "vitest";
import { SHOP_COPY, shopEach, shopHref, shopLines, shopRowSummary, shopSubtitle, tripShopLines } from "../src/lib/shop";

describe("shopSubtitle", () => {
  it("the day, then the lures and how many of each", () => {
    expect(shopSubtitle("2026-12-19", { lures: 2, each: 2 })).toBe("Sat, Dec 19 · 2 lures, 2 of each");
  });
  it("no day, one lure, one of it", () => {
    expect(shopSubtitle(null, { lures: 1, each: 1 })).toBe("1 lure");
    expect(shopSubtitle("junk", { lures: 1, each: 3 })).toBe("1 lure, 3 of it");
  });
  it("different counts say no count", () => {
    expect(shopSubtitle(null, { lures: 3, each: null })).toBe("3 lures");
  });
});

describe("from Home's rows", () => {
  const rows = [
    { name: "Plug", count: 2, first: { lure_id: "p", finish_id: "pf" } },
    { name: "Meat rig", count: 2, first: { lure_id: "m", finish_id: "mf" } },
  ];
  it("each kind's top colour, in the number of lines that run it", () => {
    expect(shopLines(rows)).toEqual([{ size: "p", colorway: "pf", qty: 2 }, { size: "m", colorway: "mf", qty: 2 }]);
    expect(shopHref(shopLines(rows), "2026-12-19")).toBe("/shop?i=p.pf.2,m.mf.2&d=2026-12-19");
  });
  it("the planning row's summary names no price", () => {
    expect(shopRowSummary(rows)).toBe("Plug and meat rig · 2 of each");
    expect(shopRowSummary([...rows, { name: "Spoon", count: 1, first: { lure_id: "s", finish_id: "sf" } }])).toBe("Plug, meat rig and spoon");
    expect(shopRowSummary([{ name: "Spoon", count: 1 }])).toBe("Spoon");
  });
  it("shopEach", () => {
    expect(shopEach([{ qty: 2 }, { qty: 2 }])).toBe(2);
    expect(shopEach([{ qty: 2 }, { qty: 1 }])).toBeNull();
  });
});

describe("tripShopLines", () => {
  it("what was on each line, one per line; typed-in lures left out", () => {
    const set = (lure_id: string | null, finish_id: string | null) => ({ lure_id, finish_id });
    expect(tripShopLines([
      { current: set("a", "x"), last: null },
      { current: null, last: set("a", "x") },
      { current: null, last: set("b", "y") },
      { current: set(null, null), last: null },
      { current: null, last: null },
    ])).toEqual([{ size: "a", colorway: "x", qty: 2 }, { size: "b", colorway: "y", qty: 1 }]);
  });
});

describe("the fine print", () => {
  it("says each lure is bought at its own store, and never adds them up", () => {
    expect(SHOP_COPY.fine(2)).toMatch(/^Each lure is bought at its own store\. Prices are for 2 and don't include shipping\./);
    expect(SHOP_COPY.fine(1)).toMatch(/^Each lure is bought at its own store\. Prices don't include shipping\./);
    expect(SHOP_COPY.fine(null)).not.toMatch(/total/i);
  });
});
