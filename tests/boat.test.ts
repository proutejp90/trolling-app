import { beforeEach, describe, expect, it } from "vitest";
import {
  BOAT_KEY, boatInput, decodeSetupParam, defaultSetupOf, emptyBoat, encodeSetupParam, hasBoat, mergeAtSignIn, nearestPort, preferredTarget, readDeviceBoat, writeDeviceBoat,
  clearDeviceBoat, type Boat,
} from "@/lib/boat";
import { TYPICAL_BOAT } from "@recommender/engine";

class MemoryStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
const boat = (over: Partial<Boat> = {}): Boat => ({ ...emptyBoat(), ...over });
const full = boat({ default_port: "Ludington", preferred_targets: ["lake_trout"], setups: [{ id: null, name: "Full spread", is_default: true, people_fishing: 3, rods: [...TYPICAL_BOAT] }] });

describe("preferred targets (docs/SETUP-FLOW-SPEC.md, step 3)", () => {
  it("picks the first of the season's fish the angler switched on and the app has rules for", () => {
    expect(preferredTarget(["Steelhead", "Brown trout", "Lake trout"], ["lake_trout"])).toBe("lake_trout");
    expect(preferredTarget(["Brown trout", "Coho", "Lake trout", "Steelhead"], ["salmon", "lake_trout"])).toBe("chinook");
    expect(preferredTarget(["Brown trout", "Coho", "Lake trout"], ["lake_trout", "brown_trout"])).toBe("brown_trout");
  });
  it("leaves it to the season when none of its fish is switched on, or only steelhead, which has no rules of its own", () => {
    expect(preferredTarget(["Chinook"], ["lake_trout"])).toBeNull();
    expect(preferredTarget(["Steelhead", "Brown trout"], ["steelhead"])).toBeNull();
    expect(preferredTarget(["Chinook"], [])).toBeNull();
  });
});

describe("the setup on the device before sign-in", () => {
  let store: MemoryStorage;
  beforeEach(() => { store = new MemoryStorage(); });
  it("is kept under one key and cleared after it is written to the account", () => {
    expect(readDeviceBoat(store)).toBeNull();
    writeDeviceBoat(store, { boat: full, offered: true, pending: true, save_line_dismissed: false });
    expect(Object.keys(Object.fromEntries(store.m))).toEqual([BOAT_KEY]);
    expect(readDeviceBoat(store)!.boat.default_port).toBe("Ludington");
    clearDeviceBoat(store);
    expect(readDeviceBoat(store)).toBeNull();
  });
  it("throws away anything that is not a setup", () => {
    store.setItem(BOAT_KEY, "{not json");
    expect(readDeviceBoat(store)).toBeNull();
    store.setItem(BOAT_KEY, JSON.stringify({ boat: { setups: [{ rods: [{ rod_type: "thumper", count: 2 }] }] } }));
    expect(readDeviceBoat(store)).toBeNull();
  });
  it("travels in the sign-in link, so opening it on another device brings the setup along", () => {
    const param = encodeSetupParam(full);
    expect(param).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSetupParam(param)).toEqual(boatInput.parse(full));
    expect(decodeSetupParam("garbage")).toBeNull();
  });
});

describe("signing in with a setup on the device", () => {
  it("writes the device's setup to an account that has none", () => {
    expect(mergeAtSignIn(full, emptyBoat())).toEqual({ use: full, write: true, told: null });
  });
  it("keeps the account's setup when it has one, and says so in one line when the two differ", () => {
    const account = boat({ default_port: "Pentwater" });
    expect(mergeAtSignIn(full, account)).toEqual({ use: account, write: false, told: "Your account's setup is used. The one made on this phone was set aside." });
    expect(mergeAtSignIn(account, account).told).toBeNull();
    expect(mergeAtSignIn(null, account)).toEqual({ use: account, write: false, told: null });
  });
  it("knows a setup when it sees one", () => {
    expect(hasBoat(emptyBoat())).toBe(false);
    expect(hasBoat(boat({ default_port: "Ludington" }))).toBe(true);
    expect(hasBoat(boat({ preferred_targets: ["salmon"] }))).toBe(true);
    expect(defaultSetupOf(full)!.name).toBe("Full spread");
    expect(defaultSetupOf(emptyBoat())).toBeNull();
  });
});

describe("Use my location", () => {
  it("picks the nearest port and keeps nothing of the position", () => {
    const ports = [{ name: "Grand Haven", lat: 43.058, lon: -86.253 }, { name: "Ludington", lat: 43.955, lon: -86.455 }];
    expect(nearestPort(ports, { lat: 43.9, lon: -86.4 })).toBe("Ludington");
  });
});

describe("how many rods a setup holds", () => {
  const setupOf = (count: number) => ({ setups: [{ name: "Big boat", rods: [{ rod_type: "downrigger", count }] }] });
  it("takes 18 rods, three each for six anglers, and more: 12 is not a limit", () => {
    expect(boatInput.safeParse(setupOf(18)).success).toBe(true);
    expect(boatInput.safeParse({ setups: [{ name: "Big boat", rods: [{ rod_type: "downrigger", count: 9 }, { rod_type: "copper", count: 9, copper_ft: 300 }, { rod_type: "flat_line", count: 6 }] }] }).success).toBe(true);
  });
  it("still refuses a count no boat runs, as a guard on what the server stores", () => {
    expect(boatInput.safeParse(setupOf(100)).success).toBe(false);
    expect(boatInput.safeParse(setupOf(0)).success).toBe(false);
  });
});
