/** The admin lake switch (docs/LAKES-WALLEYE-SPEC.md, 1): off, testing or on, per lake; Lake Michigan stays on. */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activeLakes, adminLakes, lakeState, setLakeState } from "../src/server/lakes";

const url = process.env.DATABASE_URL;

describe("a lake's switch in words", () => {
  it("is off, testing or on", () => {
    expect(lakeState({ active: false, admin_only: false })).toBe("off");
    expect(lakeState({ active: false, admin_only: true })).toBe("off");
    expect(lakeState({ active: true, admin_only: true })).toBe("testing");
    expect(lakeState({ active: true, admin_only: false })).toBe("on");
  });
});

describe.skipIf(!url)("the admin lake switch", () => {
  let db: pg.Client;
  let before: { id: string; active: boolean; admin_only: boolean }[];
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url }); await db.connect();
    before = (await db.query("select id, active, admin_only from public.lakes")).rows;
    await db.query("update public.lakes set active = (id = 'michigan'), admin_only = false");
  });
  afterAll(async () => {
    for (const l of before) await db.query("update public.lakes set active = $2, admin_only = $3 where id = $1", [l.id, l.active, l.admin_only]);
    await db.end();
  });
  const seen = async (admin: boolean) => (await activeLakes(db, { admin })).map((l) => l.id);

  it("lists every lake with its switch and its ports", async () => {
    const lakes = await adminLakes(db);
    expect(lakes.find((l) => l.id === "michigan")).toMatchObject({ name: "Lake Michigan", state: "on" });
    expect(lakes.find((l) => l.id === "erie")).toMatchObject({ state: "off", ports: 4 });
    expect(lakes.find((l) => l.id === "michigan")!.ports).toBeGreaterThanOrEqual(10);
  });
  it("testing shows the lake to admins alone; on shows it to everyone; off to nobody", async () => {
    expect(await setLakeState(db, "erie", "testing")).toMatchObject({ lake: { id: "erie", state: "testing" } });
    expect(await seen(false)).toEqual(["michigan"]);
    expect(await seen(true)).toContain("erie");
    expect(await setLakeState(db, "erie", "on")).toMatchObject({ lake: { state: "on" } });
    expect(await seen(false)).toContain("erie");
    expect(await setLakeState(db, "erie", "off")).toMatchObject({ lake: { state: "off" } });
    expect(await seen(true)).toEqual(["michigan"]);
    // Off clears the testing flag too, so the next "on" is not left half set.
    expect((await db.query("select active, admin_only from public.lakes where id = 'erie'")).rows[0]).toEqual({ active: false, admin_only: false });
  });
  it("Lake Michigan stays on", async () => {
    for (const s of ["off", "testing"]) expect(await setLakeState(db, "michigan", s)).toEqual({ problems: ["Lake Michigan stays on."] });
    expect(await seen(false)).toEqual(["michigan"]);
    expect(await setLakeState(db, "michigan", "on")).toMatchObject({ lake: { state: "on" } });
  });
  it("a lake with no ports cannot be shown, and can still be turned off", async () => {
    const empty = (await adminLakes(db)).find((l) => l.ports === 0);
    if (!empty) return;
    expect(await setLakeState(db, empty.id, "on")).toEqual({ problems: [`${empty.name} has no ports yet, so there is nothing to show.`] });
    expect(await setLakeState(db, empty.id, "testing")).toHaveProperty("problems");
    expect(await setLakeState(db, empty.id, "off")).toHaveProperty("lake");
  });
  it("refuses anything that is not a lake and a setting, and changes nothing", async () => {
    for (const [id, state] of [["erie", "maybe"], ["atlantis", "on"], [null, "on"], ["erie", null], [{ id: "erie" }, "on"], ["erie'; drop table lakes; --", "on"]] as [unknown, unknown][]) {
      expect(await setLakeState(db, id, state)).toHaveProperty("problems");
    }
    expect(await seen(true)).toEqual(["michigan"]);
  });
});
