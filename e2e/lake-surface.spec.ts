/**
 * The lake map's water filled by the lake model's surface temperature (docs/PORT-MAP-REPORTS.md, 3.1). A grid is
 * stored here as the lake model job would store it: cells whose centres are inside the shoreline, cooler to the north.
 * The server's clock is 2026-10-14 14:00 UTC (playwright.config.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { lakeGeoJSON } from "../src/lib/lake-map";
import { LAKE_OUTLINE } from "../src/lib/lake-outline";
import { screens } from "./screens";

const NOW = "2026-10-14T14:00:00Z";
const VALID = "2026-10-14T12:00:00Z";

/** Whether a point is inside the lake: ray casting over every ring, so the islands are holes. */
function inLake(lat: number, lon: number, rings: [number, number][][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function grid(): number[][] {
  const rings = lakeGeoJSON(LAKE_OUTLINE).geometry.coordinates;
  const cells: number[][] = [];
  for (let r = Math.floor(41.6 / 0.05); r <= Math.floor(46.1 / 0.05); r++) {
    for (let c = Math.floor(-88.1 / 0.05); c <= Math.floor(-84.8 / 0.05); c++) {
      const lat = Math.round((r + 0.5) * 0.05 * 1e4) / 1e4, lon = Math.round((c + 0.5) * 0.05 * 1e4) / 1e4;
      if (!inLake(lat, lon, rings)) continue;
      // 55 °F at the south end down to 46 °F at the north, a little warmer near the east shore.
      const f = 55 - (lat - 41.6) * 2 + (lon + 87) * 0.6;
      // The break: about 20 ft in the south, deeper to the north; mixed (barely cooling) north of 45.3°N.
      const breakM = Math.round((6 + (lat - 41.6) * 3) * 10) / 10, cooling = lat > 45.3 ? 0.5 : 6;
      cells.push([lat, lon, Math.round(((f - 32) * 5) / 9 * 100) / 100, breakM, cooling]);
    }
  }
  return cells;
}

test.describe.configure({ mode: "serial" });

test.describe("lake map: surface temperature fill", () => {
  let db: pg.Client;
  let cells: number[][];
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    cells = grid();
    await db.query("delete from public.lake_surface");
    await db.query("insert into public.lake_surface (run_at, valid_at, cell_deg, cells) values ($1, $1, 0.05, $2)", [VALID, JSON.stringify(cells)]);
  });
  test.afterAll(async () => { await db.query("delete from public.lake_surface"); await db.end(); });

  async function open(page: Page) {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/map");
  }
  const range = () => {
    const f = cells.map((c) => Math.round((c[2]! * 9) / 5 + 32));
    return { min: Math.min(...f), max: Math.max(...f) };
  };

  test("MapLibre fills the water from the grid, with a key: the ramp, its ends, and the run it is modeled from", async ({ page }) => {
    expect(cells.length).toBeGreaterThan(500);
    await open(page);
    const map = page.locator("[data-lake-map]");
    await expect(map).toHaveAttribute("data-engine", "maplibre");
    await expect(map).toHaveAttribute("data-surface-cells", String(cells.length));
    const { min, max } = range();
    const legend = page.locator("[data-surface-legend]");
    await expect(legend).toContainText("Surface temperature, °F");
    await expect(legend.locator(".lake-legend-ends")).toHaveText(`${min}°${max}°`);
    await expect(legend).toContainText("Modeled · run 8:00 AM");
    await expect(map.locator(".lake-gl-canvas")).toHaveAttribute("aria-label", new RegExp(`shaded by modeled surface temperature, ${min} to ${max} °F`));
    // The legend is on the grid with every other row, 12px in from each side.
    const box = (await legend.boundingBox())!;
    expect(Math.abs(box.x - 12)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.x + box.width - 378)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(500);
    await screens(page, "lake-surface", [390]);
  });

  test("the switch shows how deep the break is instead, with mixed water marked as such, and back", async ({ page }) => {
    await open(page);
    const legend = page.locator("[data-surface-legend]");
    const layers = legend.getByRole("group", { name: "What the water shows" });
    await expect(layers.getByRole("button", { name: "Surface temp" })).toHaveAttribute("aria-pressed", "true");
    for (const b of await layers.getByRole("button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await layers.getByRole("button", { name: "Break depth" }).click();
    await expect(page.locator("[data-lake-map]")).toHaveAttribute("data-layer", "break");
    await expect(legend).toContainText("Break depth, ft");
    const ft = cells.filter((c) => c[4]! * 9 / 5 >= 2).map((c) => Math.round(c[3]! * 3.28084));
    await expect(legend.locator(".lake-legend-ends")).toHaveText(`${Math.min(...ft)} ft · shallowdeep · ${Math.max(...ft)} ft`);
    await expect(legend).toContainText("Mixed: no break");
    await expect(page.locator("[data-lake-map] .lake-gl-canvas")).toHaveAttribute("aria-label", /shaded by the modeled depth of the break/);
    await page.waitForTimeout(500);
    await screens(page, "lake-break", [390]);
    await layers.getByRole("button", { name: "Surface temp" }).click();
    await expect(legend).toContainText("Surface temperature, °F");
  });

  test("the SVG map draws the same cells, clipped to the shoreline, where the phone has no WebGL", async ({ page }) => {
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return /webgl/.test(kind) ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
    await open(page);
    const map = page.locator("[data-lake-map]");
    await expect(map).toHaveAttribute("data-engine", "svg");
    await expect(map.locator(".lake-surface rect")).toHaveCount(cells.length);
    await expect(page.locator("[data-surface-legend]")).toBeVisible();
    await screens(page, "lake-surface-svg", [390]);
    // The break layer in SVG: mixed cells in grey.
    await page.locator("[data-surface-legend]").getByRole("button", { name: "Break depth" }).click();
    await expect(map).toHaveAttribute("data-layer", "break");
    expect(await map.locator(".lake-surface rect[fill='var(--ink-3)']").count()).toBe(cells.filter((c) => c[4]! * 9 / 5 < 2).length);
  });

  test("with no grid in the last day, the water is plain and there is no key", async ({ page }) => {
    await db.query("update public.lake_surface set valid_at = '2026-10-12T12:00:00Z'");
    await open(page);
    await expect(page.locator("[data-lake-map]")).toHaveAttribute("data-surface-cells", "0");
    await expect(page.locator("[data-surface-legend]")).toHaveCount(0);
    await db.query("update public.lake_surface set valid_at = $1", [VALID]);
  });
});
