/**
 * The radar step of the conditions job (docs/WEATHER-RADAR.md, 4), against Postgres and the Mesonet run and tiles
 * recorded on 2026-12-05 (fixtures/radar). Skipped without DATABASE_URL. No test here reaches the network.
 */
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshRadar } from "../src/server/jobs/radar";
import { radarFor } from "../src/server/conditions";

const url = process.env.DATABASE_URL;
const NOW = new Date("2026-12-05T22:37:49Z");

describe.skipIf(!url)("the radar line from the recorded run", () => {
  let db: pg.Client;
  const line = async (port: string) => (await db.query("select r.* from public.radar_lines r join public.ports p on p.id = r.port_id where p.name = $1", [port])).rows[0];

  beforeAll(async () => { db = new pg.Client({ connectionString: url }); await db.connect(); });
  afterAll(async () => { await db.query("delete from public.radar_lines"); await db.end(); });
  beforeEach(async () => { vi.stubGlobal("fetch", () => { throw new Error("a test tried to reach the network"); }); process.env.FIXTURES = "replay:radar"; await db.query("delete from public.radar_lines"); });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.FIXTURES; });

  it("samples the 20:00 run's 24 frames and the 22:35 live frame, three tiles each, and stores every port's line", async () => {
    const s = await refreshRadar(db, NOW);
    expect(s.errors).toEqual([]);
    expect(s).toMatchObject({ run: "2026-12-05T20:00:00.000Z", live: "2026-12-05T22:35:00.000Z", sampled_run: true, tiles: 75 });
    expect(s.lines).toHaveLength(10);
    // That evening the model brought rain to every port, earliest in the south.
    expect(s.lines.every((l) => l.kind === "rain")).toBe(true);
    expect(await line("Muskegon")).toMatchObject({ kind: "rain", source: "model", at: new Date("2026-12-05T23:00:00Z"), run_at: new Date("2026-12-05T20:00:00Z"), live_at: new Date("2026-12-05T22:35:00Z") });
    expect((await line("Leland")).at).toEqual(new Date("2026-12-06T03:00:00Z"));
    expect((await line("St. Joseph")).frames).toHaveLength(24);
  });

  it("does not sample the same run twice, and moves the line on with the clock from the stored frames", async () => {
    await refreshRadar(db, NOW);
    const later = await refreshRadar(db, new Date("2026-12-06T05:10:00Z"));
    expect(later).toMatchObject({ sampled_run: false, tiles: 3 });
    // By 05:10 the rain near Muskegon has passed in the model; the frames left are dry to 14:00.
    expect(await line("Muskegon")).toMatchObject({ kind: "dry", hours: 8 });
  });

  it("keeps the stored frames' line when the Mesonet can't be read, and says nothing when there are none", async () => {
    // The winter set has no radar files, as if the Mesonet were down.
    process.env.FIXTURES = "replay:winter";
    const none = await refreshRadar(db, NOW);
    expect(none.errors).toEqual([expect.stringMatching(/^Radar model run: No fixture/), expect.stringMatching(/^Radar live: No fixture/)]);
    expect(await line("Muskegon")).toMatchObject({ kind: null });
    process.env.FIXTURES = "replay:radar";
    await refreshRadar(db, NOW);
    process.env.FIXTURES = "replay:winter";
    await refreshRadar(db, NOW);
    expect(await line("Muskegon")).toMatchObject({ kind: "rain", run_at: new Date("2026-12-05T20:00:00Z"), live_at: new Date("2026-12-05T22:35:00Z") });
  });

  it("reaches a request as the port's radar facts", async () => {
    await refreshRadar(db, NOW);
    const port = (await db.query("select id from public.ports where name = 'Muskegon'")).rows[0];
    expect(await radarFor(db, port.id)).toMatchObject({ kind: "rain", source: "model", at: "2026-12-05T23:00:00.000Z", run_at: "2026-12-05T20:00:00.000Z", live_at: "2026-12-05T22:35:00.000Z", near_miles: 10, light_dbz: 20, heavy_dbz: 45 });
  });
});
