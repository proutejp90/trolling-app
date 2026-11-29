import { describe, expect, it } from "vitest";
import { tempBands } from "../src/lib/temp-bands";

const band = { min: 42, max: 55 };
const profile = [{ depth_ft: 0, temp_f: 68 }, { depth_ft: 30, temp_f: 62 }, { depth_ft: 50, temp_f: 52 }, { depth_ft: 80, temp_f: 44 }, { depth_ft: 120, temp_f: 40 }];

describe("temperature bands by depth, from a measured profile", () => {
  it("splits the water into warm, target and cold where the profile crosses the band", () => {
    expect(tempBands(profile, band)).toEqual([
      { kind: "warm", label: "Warm, to 44 ft", from: 0, to: 44 },
      { kind: "target", label: "42 to 55 °F, 44 to 100 ft", from: 44, to: 100 },
      { kind: "cold", label: "Cold, below 100 ft", from: 100, to: 120 },
    ]);
  });
  it("has no cold band when the deepest reading is still in the band", () => {
    expect(tempBands(profile.slice(0, 4), band)).toEqual([
      { kind: "warm", label: "Warm, to 44 ft", from: 0, to: 44 },
      { kind: "target", label: "42 to 55 °F, 44 to 80 ft", from: 44, to: 80 },
    ]);
  });
  it("has no warm band when the surface is already in the band", () => {
    expect(tempBands([{ depth_ft: 0, temp_f: 50 }, { depth_ft: 40, temp_f: 44 }, { depth_ft: 80, temp_f: 40 }], band)?.map((b) => b.kind)).toEqual(["target", "cold"]);
  });
  it("sorts the readings by depth first", () => {
    expect(tempBands([...profile].reverse(), band)?.[0]).toEqual({ kind: "warm", label: "Warm, to 44 ft", from: 0, to: 44 });
  });
  it("gives nothing when the profile never reaches the band, is all inside it, or is too short", () => {
    expect(tempBands(profile.slice(0, 2), band)).toBeNull();
    expect(tempBands([{ depth_ft: 0, temp_f: 50 }, { depth_ft: 40, temp_f: 48 }, { depth_ft: 80, temp_f: 45 }], band)).toBeNull();
    expect(tempBands([{ depth_ft: 0, temp_f: 68 }, { depth_ft: 50, temp_f: 52 }], band)).toBeNull();
    expect(tempBands(null, band)).toBeNull();
  });
});
