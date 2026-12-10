import { describe, expect, it } from "vitest";
import { lakeCacheHeaders } from "../src/server/lake";

describe("the lake map's data is never kept by a cache", () => {
  // A CDN copy answered a request for Lake Erie with Lake Michigan's data: the copy was keyed on the path alone.
  it("a visitor's answer names no CDN lifetime and is not stored", () => {
    const h = lakeCacheHeaders(false);
    expect(h).toEqual({ "Cache-Control": "no-store" });
    expect(Object.keys(h).some((k) => /netlify/i.test(k))).toBe(false);
  });
  it("an admin's answer, which may hold a lake in testing, is private and not stored", () => {
    expect(lakeCacheHeaders(true)).toEqual({ "Cache-Control": "private, no-store" });
  });
});
