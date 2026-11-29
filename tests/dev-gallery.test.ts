import { describe, expect, it } from "vitest";
import { galleryAllowed } from "../src/lib/dev-gallery";

describe("the component test page", () => {
  it("is served in development", () => expect(galleryAllowed({ NODE_ENV: "development" })).toBe(true));
  it("is not served by a production build", () => {
    expect(galleryAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(galleryAllowed({ NODE_ENV: "production", DEV_GALLERY: "0" })).toBe(false);
    expect(galleryAllowed({ NODE_ENV: "production", DEV_GALLERY: "true" })).toBe(false);
  });
  it("is served to the browser tests, which start the built app with DEV_GALLERY=1", () => expect(galleryAllowed({ NODE_ENV: "production", DEV_GALLERY: "1" })).toBe(true));
});
