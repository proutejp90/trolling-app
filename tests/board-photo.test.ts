import { describe, expect, it } from "vitest";
import { cropFor, fitSize, wallToIso } from "@/lib/board-photo";

describe("fitSize", () => {
  it("brings the long side down to 1600 and never scales up", () => {
    expect(fitSize(4032, 3024)).toEqual({ w: 1600, h: 1200 });
    expect(fitSize(3024, 4032)).toEqual({ w: 1200, h: 1600 });
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
  });
});

describe("cropFor", () => {
  it("free at zoom 1 is the whole picture", () => expect(cropFor(4000, 3000, null, 1, 0, 0)).toEqual({ x: 0, y: 0, w: 4000, h: 3000 }));
  it("1:1 at zoom 1 is the largest square, centred", () => expect(cropFor(4000, 3000, 1, 1, 0, 0)).toEqual({ x: 500, y: 0, w: 3000, h: 3000 }));
  it("3:4 on a wide picture uses the full height", () => expect(cropFor(4000, 3000, 3 / 4, 1, 0, 0)).toEqual({ x: 875, y: 0, w: 2250, h: 3000 }));
  it("zoom shrinks the crop, and pan runs to each edge and no further", () => {
    expect(cropFor(4000, 3000, 4 / 3, 2, 0, 0)).toEqual({ x: 1000, y: 750, w: 2000, h: 1500 });
    expect(cropFor(4000, 3000, 4 / 3, 2, -1, -1)).toEqual({ x: 0, y: 0, w: 2000, h: 1500 });
    expect(cropFor(4000, 3000, 4 / 3, 2, 5, 5)).toEqual({ x: 2000, y: 1500, w: 2000, h: 1500 });
  });
});

describe("wallToIso", () => {
  it("is null with no capture time or a broken one", () => {
    expect(wallToIso(null)).toBeNull();
    expect(wallToIso("not a time")).toBeNull();
  });
  it("reads a wall time as this phone's local time", () => {
    expect(wallToIso("2026-08-28T06:42:10")).toBe(new Date(2026, 7, 28, 6, 42, 10).toISOString());
  });
});
