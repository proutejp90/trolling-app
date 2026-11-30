import { describe, expect, it } from "vitest";
import { clearPhone, emailMatches } from "../src/lib/account";
import { IMPROVE_QUESTION, PRIVACY_DATE, PRIVACY_SECTIONS, PRIVACY_VERSION } from "../src/lib/privacy";

class Store {
  map = new Map<string, string>();
  constructor(keys: string[]) { for (const k of keys) this.map.set(k, "x"); }
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
}
const U = "11111111-2222-3333-4444-555555555555";
const phone = () => new Store(["theme", `trolling-log:${U}`, `trolling-log:other`, "last-recommendation", "port-order", "clarity:Muskegon", "catalog", "start-trip-wanted", "sb-e2e-auth-token", `answered:${U}`]);

describe("emailMatches", () => {
  it("accepts the account's own email, ignoring case and spaces at the ends, and nothing else", () => {
    expect(emailMatches("  Angler@Example.com ", "angler@example.com")).toBe(true);
    expect(emailMatches("angler@example.co", "angler@example.com")).toBe(false);
    expect(emailMatches("", "angler@example.com")).toBe(false);
    expect(emailMatches("angler@example.com", null)).toBe(false);
  });
});

describe("clearPhone", () => {
  it("Delete my log clears only this angler's saved log and the start-a-trip wish", () => {
    const s = phone();
    expect(clearPhone(s, "log", U).sort()).toEqual([`trolling-log:${U}`, "start-trip-wanted"].sort());
    expect(s.map.has("last-recommendation")).toBe(true);
  });
  it("Delete my account clears everything the app saved except the theme", () => {
    const s = phone();
    clearPhone(s, "account", U);
    expect([...s.map.keys()]).toEqual(["theme"]);
  });
});

describe("the privacy page", () => {
  it("carries a version and a date, and says what is kept, what is not, and the choices", () => {
    expect(PRIVACY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    expect(PRIVACY_DATE).toMatch(/\d{4}$/);
    expect(PRIVACY_SECTIONS.map((s) => s.heading)).toEqual(["What we keep", "What we do not keep", "Who can see it", "How we use it", "Your choices", "How long"]);
    expect(PRIVACY_SECTIONS.find((s) => s.heading === "How we use it")!.body.join(" ")).toContain("Never sold");
    expect(IMPROVE_QUESTION).toContain("without my name");
  });
});
