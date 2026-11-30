import { describe, expect, it } from "vitest";
import { noteStartIntent, takeStartIntent } from "../src/lib/start-intent";

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const T = Date.UTC(2026, 9, 14, 14);

describe("Start a trip from the dashboard", () => {
  it("remembers the wish from the address, and gives the address back without it", () => {
    const s = store();
    expect(noteStartIntent("https://app.example/log?start=1", s, T)).toBe("/log");
    expect(noteStartIntent("https://app.example/log?start=1&x=2#top", s, T)).toBe("/log?x=2#top");
    expect(takeStartIntent(s, T + 60_000)).toBe(true);
  });
  it("does nothing for an ordinary visit to the log", () => {
    const s = store();
    expect(noteStartIntent("https://app.example/log", s, T)).toBeNull();
    expect(noteStartIntent("https://app.example/log?start=yes", s, T)).toBeNull();
    expect(takeStartIntent(s, T)).toBe(false);
  });
  it("is used once, and not at all after half an hour", () => {
    const s = store();
    noteStartIntent("https://app.example/log?start=1", s, T);
    expect(takeStartIntent(s, T + 5 * 60_000)).toBe(true);
    expect(takeStartIntent(s, T + 6 * 60_000)).toBe(false);
    noteStartIntent("https://app.example/log?start=1", s, T);
    expect(takeStartIntent(s, T + 31 * 60_000)).toBe(false);
    expect(takeStartIntent(s, T + 1)).toBe(false); // the stale wish was thrown away, not kept for later
  });
  it("a device that keeps nothing still opens the log", () => {
    const broken = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); }, removeItem: () => { throw new Error("no"); } };
    expect(noteStartIntent("https://app.example/log?start=1", broken, T)).toBe("/log");
    expect(takeStartIntent(broken, T)).toBe(false);
  });
});
