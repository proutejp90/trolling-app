/** The lake drawer (docs/LAKE-DRAWER.md): its rows, a lake's ports, and the small shapes. */
import { describe, expect, it } from "vitest";
import { drawerPorts, drawerRows, thumbPath } from "@/lib/lake-drawer";
import type { PickerPort } from "@/lib/port-picker";

const port = (name: string, lake: string, lat: number, target_species: string[], basin: string | null = null): PickerPort =>
  ({ name, state: "MI", lat, lon: -83, lake, basin, target_species, sort_north_south: null });
const PORTS = [
  port("Ludington", "michigan", 43.95, ["chinook", "lake_trout"]),
  port("Grand Haven", "michigan", 43.06, ["chinook", "lake_trout"]),
  port("Rogers City", "huron", 45.42, ["chinook", "walleye"], "huron_main"),
  port("Alpena", "huron", 45.06, ["chinook", "walleye"], "huron_main"),
  port("Bay Port", "huron", 43.85, ["walleye"], "saginaw_outer"),
  port("Linwood", "huron", 43.74, ["walleye"], "saginaw_inner"),
  port("Sebewaing", "huron", 43.73, ["walleye"], "saginaw_inner"),
  port("Port Clinton", "erie", 41.51, ["walleye"], "erie_west"),
];
const TABS = [{ id: "michigan", label: "Michigan", name: "Lake Michigan" }, { id: "huron", label: "Huron", name: "Lake Huron" }, { id: "erie", label: "Erie", name: "Lake Erie" }];

describe("the drawer's rows", () => {
  it("lists each lake with its fish, and where it goes: the current port, the last one used there, or none", () => {
    const rows = drawerRows(TABS, PORTS, "Grand Haven", { huron: "Linwood", erie: "Nowhere" });
    expect(rows).toEqual([
      { id: "michigan", name: "Lake Michigan", fish: "Salmon and trout", current: true, goTo: "Grand Haven" },
      { id: "huron", name: "Lake Huron", fish: "Walleye and salmon", current: false, goTo: "Linwood" },
      // A remembered port that isn't on the lake's list any more is no place to go.
      { id: "erie", name: "Lake Erie", fish: "Walleye", current: false, goTo: null },
    ]);
  });
});

describe("a lake opened", () => {
  it("puts the remembered port first, then the rest north to south, four at most, and counts them all", () => {
    const got = drawerPorts(PORTS, "huron", { huron: "Linwood" }, null);
    expect(got.ports.map((p) => p.name)).toEqual(["Linwood", "Rogers City", "Alpena", "Bay Port"]);
    expect(got.total).toBe(5);
    expect(got.more).toBe(true);
  });
  it("on the current lake lists the other ports", () => {
    const got = drawerPorts(PORTS, "michigan", { michigan: "Grand Haven" }, "Grand Haven");
    expect(got.ports.map((p) => p.name)).toEqual(["Ludington"]);
    expect(got.more).toBe(false);
  });
});

describe("the small shape", () => {
  it("fits the shore inside the box with room at the edges", () => {
    const d = thumbPath([[[-84, 46], [-82, 46], [-82, 43], [-84, 43], [-84, 46]]], 44, 40);
    const xy = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    for (const [x, y] of xy) { expect(x).toBeGreaterThanOrEqual(2); expect(x).toBeLessThanOrEqual(42); expect(y).toBeGreaterThanOrEqual(2); expect(y).toBeLessThanOrEqual(38); }
  });
  it("is empty with no shore", () => expect(thumbPath([], 44, 40)).toBe(""));
});
