/** "Look at the lake" (docs/PORT-CAMERAS.md): which cameras a port shows, in what order, and what each one may load. */
import { describe, expect, it } from "vitest";
import { cardEntries, checkWebcam, type Webcam } from "@/lib/webcams";
import { webcams as seeded } from "../seed/webcams";

const cam = (over: Partial<Webcam>): Webcam => ({
  id: over.name ?? "x", port: "Muskegon", name: "Cam", operator: "Someone", operator_type: "local", view: "The channel",
  url: "https://example.org/cam", embed_kind: "link", embed_ref: null, permission_note: null, checked_at: null, active: true, sort: 0, failed_checks: 0, ...over,
});

describe("the card's entries", () => {
  it("puts NOAA stills first, then streams, then links, each kind in its sort order, and shows at most three", () => {
    const out = cardEntries([
      cam({ name: "Link B", sort: 2 }), cam({ name: "Link A", sort: 1 }),
      cam({ name: "Stream", embed_kind: "youtube", embed_ref: "UCabc", sort: 9 }),
      cam({ name: "Still", embed_kind: "noaa_still", embed_ref: "https://example.gov/latest.jpg", sort: 5 }),
    ]);
    expect(out.map((c) => c.name)).toEqual(["Still", "Stream", "Link A"]);
  });

  it("leaves out a retired camera, and an embedded kind with nothing to embed falls back to its link", () => {
    const out = cardEntries([cam({ name: "Retired", active: false }), cam({ name: "No ref", embed_kind: "noaa_still", embed_ref: null })]);
    expect(out.map((c) => [c.name, c.embed_kind])).toEqual([["No ref", "link"]]);
  });

  it("gives a port with no cameras no entries", () => expect(cardEntries([])).toEqual([]));
});

describe("checking a camera's entry before it is saved", () => {
  it("needs a name, an operator and an https page, and a known kind", () => {
    expect(checkWebcam({ name: "", operator: "City", url: "http://x.org", embed_kind: "other" })).toEqual([
      "Give the camera a name.", "The camera's page must start with https://.", "Pick how the camera shows: YouTube, NOAA still or link.",
    ]);
    expect(checkWebcam({ name: "Pier", operator: "City", url: "https://city.gov/cam", embed_kind: "link" })).toEqual([]);
  });

  it("an embedded camera needs written permission noted, unless it is NOAA's own", () => {
    expect(checkWebcam({ name: "Pier", operator: "EarthCam", url: "https://earthcam.com/x", embed_kind: "youtube", embed_ref: "UCabc" })).toEqual(["An embedded camera needs the operator's written permission noted (DECISIONS.md)."]);
    expect(checkWebcam({ name: "Pier", operator: "EarthCam", url: "https://earthcam.com/x", embed_kind: "youtube", embed_ref: "UCabc", permission_note: "Email from EarthCam, 2026-12-10" })).toEqual([]);
    expect(checkWebcam({ name: "Channel", operator: "NOAA GLERL", url: "https://www.glerl.noaa.gov/metdata/", embed_kind: "noaa_still", embed_ref: "https://www.glerl.noaa.gov/x.jpg" })).toEqual([]);
  });
});

describe("the seeded Lake Michigan cameras", () => {
  it("are the owner's rows confirmed as an operator page or NOAA's, all shown as links for now, at most three a port", () => {
    expect(seeded.map((c) => `${c.port}: ${c.name}`)).toEqual([
      "St. Joseph: Silver Beach and lighthouse",
      "South Haven: NOAA South Haven webcam", "South Haven: South Haven beach cams",
      "Holland: MiHollandCAM, Holland State Park",
      "Grand Haven: Grand Haven pier and lighthouse",
      "Muskegon: NOAA Muskegon webcams", "Muskegon: Channel view from USS Silversides",
    ]);
    expect(seeded.every((c) => c.embed_kind === "link" && c.url.startsWith("https://"))).toBe(true);
    for (const c of seeded) expect(checkWebcam(c), c.name).toEqual([]);
  });
});

describe.runIf(process.env.DATABASE_URL)("the public cameras route", () => {
  it("answers each port with its own cameras and never lets a shared cache hand one port's to another", async () => {
    const { GET } = await import("@/app/api/webcams/route");
    const muskegon = await GET(new Request("http://x/api/webcams?port=Muskegon"));
    const pentwater = await GET(new Request("http://x/api/webcams?port=Pentwater"));
    expect(((await muskegon.json()) as { cameras: { port: string }[] }).cameras.every((c) => c.port === "Muskegon")).toBe(true);
    expect(((await pentwater.json()) as { cameras: unknown[] }).cameras).toEqual([]);
    // Netlify's CDN leaves ?port out of its cache key, so a public answer for one port was served for every port.
    for (const r of [muskegon, pentwater]) expect(r.headers.get("cache-control")).toMatch(/^private\b/);
  });
});
