/** The port picker with lake tabs (docs/LAKES-WALLEYE-SPEC.md, section 2). Pure arithmetic; the screens are in e2e/port-picker.spec.ts. */
import { describe, expect, it } from "vitest";
import { lakeOf, lakeTabs, nearMe, portsOnLake, rememberPort, searchPorts, speciesLine, switchToast, type PickerLake, type PickerPort } from "@/lib/port-picker";

const lakes: PickerLake[] = [{ id: "michigan", name: "Lake Michigan" }, { id: "huron", name: "Lake Huron" }, { id: "st_clair", name: "Lake St. Clair" }, { id: "erie", name: "Lake Erie" }];
const salmon = ["chinook", "brown_trout", "lake_trout"];
const port = (name: string, lake: string, lat: number, lon: number, more: Partial<PickerPort> = {}): PickerPort => ({ name, state: "MI", lat, lon, lake, basin: null, target_species: lake === "michigan" ? salmon : ["walleye"], sort_north_south: null, ...more });
const ludington = port("Ludington", "michigan", 43.95, -86.45), holland = port("Holland", "michigan", 42.77, -86.21);
const monroe = port("Test Monroe", "erie", 41.9, -83.3, { basin: "erie_west" }), toledo = port("Test Toledo", "erie", 41.7, -83.4, { basin: "erie_west", state: "OH" }), lorain = port("Test Lorain", "erie", 41.47, -82.18, { basin: "erie_central", state: "OH" });
const linwood = port("Test Linwood", "huron", 43.73, -83.95, { basin: "saginaw_inner" });
const all = [holland, lorain, ludington, toledo, monroe, linwood];

describe("lake tabs", () => {
  it("with ports on one lake there is no tab row", () => {
    expect(lakeTabs(lakes, [ludington, holland])).toEqual([]);
    expect(lakeTabs(lakes, [])).toEqual([]);
  });
  it("a tab appears only for a lake with a port, in the lakes' own order", () => {
    expect(lakeTabs(lakes, all).map((l) => l.id)).toEqual(["michigan", "huron", "erie"]);
    expect(lakeTabs(lakes, [ludington, monroe]).map((l) => [l.id, l.label])).toEqual([["michigan", "Michigan"], ["erie", "Erie"]]);
    expect(lakeTabs(lakes, [ludington, port("Test St. Clair Shores", "st_clair", 42.5, -82.88)]).map((l) => l.label)).toEqual(["Michigan", "St. Clair"]);
  });
});

describe("a lake's ports", () => {
  it("run north to south, under basin headings where the lake has basins", () => {
    expect(portsOnLake(all, "erie")).toEqual([{ basin: "erie_west", heading: "Western Basin", ports: [monroe, toledo] }, { basin: "erie_central", heading: "Central Basin", ports: [lorain] }]);
    expect(portsOnLake(all, "michigan")).toEqual([{ basin: null, heading: null, ports: [ludington, holland] }]);
    expect(portsOnLake(all, "huron")[0]!.heading).toBe("Saginaw Bay, inner");
  });
  it("a port's own sort order wins over its latitude", () => {
    const first = { ...toledo, sort_north_south: 1 }, second = { ...monroe, sort_north_south: 2 };
    expect(portsOnLake([second, first], "erie")[0]!.ports.map((p) => p.name)).toEqual(["Test Toledo", "Test Monroe"]);
  });
});

describe("the quiet line under a port", () => {
  it("names the fish", () => {
    expect(speciesLine(salmon)).toBe("Salmon and trout");
    expect(speciesLine(["walleye"])).toBe("Walleye");
    expect(speciesLine(["walleye", "chinook"])).toBe("Walleye and salmon");
    expect(speciesLine([])).toBe("");
  });
});

describe("near me and search", () => {
  it("near me is the three closest ports on any lake, each with its lake", () => {
    const near = nearMe(all, { lat: 41.8, lon: -83.35 }, lakes);
    expect(near.map((n) => [n.port.name, n.lake])).toEqual([["Test Monroe", "Lake Erie"], ["Test Toledo", "Lake Erie"], ["Test Lorain", "Lake Erie"]]);
    expect(near[0]!.miles).toBeLessThan(10);
  });
  it("search covers every lake and labels each result; an empty search finds nothing", () => {
    expect(searchPorts(all, "  LO ", lakes).map((r) => [r.port.name, r.lake])).toEqual([["Test Lorain", "Lake Erie"]]);
    expect(searchPorts(all, "test", lakes)).toHaveLength(4);
    expect(searchPorts(all, "l", lakes).map((r) => r.port.name)).toContain("Ludington");
    expect(searchPorts(all, " ", lakes)).toEqual([]);
  });
});

describe("switching lakes", () => {
  it("says so once the lake changes, and not within a lake", () => {
    expect(switchToast("michigan", monroe, lakes)).toBe("Now showing Lake Erie, walleye.");
    expect(switchToast("erie", ludington, lakes)).toBe("Now showing Lake Michigan, salmon and trout.");
    expect(switchToast("erie", toledo, lakes)).toBe(null);
    expect(switchToast(null, toledo, lakes)).toBe(null);
  });
  it("finds a port's lake by name, Lake Michigan when the port is not listed", () => {
    expect(lakeOf(all, "Test Lorain")).toBe("erie");
    expect(lakeOf(all, "Nowhere")).toBe("michigan");
  });
  it("remembers the port last used on each lake", () => {
    const one = rememberPort({}, monroe);
    expect(one).toEqual({ erie: "Test Monroe" });
    expect(rememberPort(rememberPort(one, ludington), toledo)).toEqual({ erie: "Test Toledo", michigan: "Ludington" });
    expect(rememberPort(one, monroe)).toBe(one);
  });
});
