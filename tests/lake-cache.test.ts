import { describe, expect, it } from "vitest";
import { lakeCacheHeaders } from "../src/server/lake";

describe("how long the lake map's data may be kept", () => {
  it("a visitor's answer is kept by the CDN for two minutes and shown stale for 15 while a fresh one is fetched; the browser keeps none", () => {
    const h = lakeCacheHeaders(false);
    expect(h["Netlify-CDN-Cache-Control"]).toBe("public, durable, s-maxage=120, stale-while-revalidate=900");
    expect(h["Cache-Control"]).toBe("public, max-age=0, must-revalidate");
    // A signed-in request is kept apart, so an admin is never answered from a visitor's copy.
    expect(h["Netlify-Vary"]).toBe("header=authorization");
  });
  it("an admin's answer, which may hold a lake in testing, is never kept", () => {
    expect(lakeCacheHeaders(true)).toEqual({ "Cache-Control": "private, no-store" });
  });
});
