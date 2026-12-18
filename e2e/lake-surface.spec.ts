/**
 * The lake map's water filled by the lake model's surface temperature (docs/PORT-MAP-REPORTS.md, 3.1). A grid is
 * stored here as the lake model job would store it: cells whose centres are inside the shoreline, cooler to the north.
 * The server's clock is 2026-10-14 14:00 UTC (playwright.config.ts).
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import pg from "pg";
import { lakeGeoJSON, tempScale, tempStops } from "../src/lib/lake-map";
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
/** Scrolls a control to the middle of the screen first: near the foot it can sit under the tabs (docs/HOME-NAV.md, 3),
 *  and a tap there would land on a tab. */
async function centred(l: Locator): Promise<Locator> {
  await l.evaluate((el) => el.scrollIntoView({ block: "center" }));
  return l;
}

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
    // The tabs at the foot mount after the page (docs/HOME-NAV.md, 3): wait for them, so a tap near the foot is not
    // made while they are still arriving and land on a tab.
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  }
  /** The scale the server fits to this grid: the middle 90% of the water in whole-degree steps. */
  const scale = () => tempScale(cells.map((c) => Math.round(((c[2]! * 9) / 5 + 32) * 10) / 10));

  test("MapLibre fills the water smoothly from the grid, with a key: a band for every step, a number at every boundary, and the run", async ({ page }) => {
    expect(cells.length).toBeGreaterThan(500);
    await open(page);
    const map = page.locator("[data-lake-map]");
    await expect(map).toHaveAttribute("data-engine", "maplibre");
    await expect(map).toHaveAttribute("data-surface-cells", String(cells.length));
    // The squares are blended into a smooth picture clipped to the shore.
    await expect(map).toHaveAttribute("data-field", "smooth");
    const s = scale();
    expect(s.bands).toBeGreaterThan(1);
    expect(s.bands).toBeLessThanOrEqual(7);
    const legend = page.locator("[data-surface-legend]");
    await expect(legend).toContainText("Surface temperature, °F");
    await expect(legend.locator(".lake-legend-ramp > span")).toHaveCount(s.bands);
    await expect(legend.locator(".lake-legend-ticks > span")).toHaveText(tempStops(s));
    await expect(legend).toContainText("Modeled · run 8:00 AM");
    await expect(map.locator(".lake-gl-canvas")).toHaveAttribute("aria-label", new RegExp(`shaded by modeled surface temperature in ${s.step} °F steps, from ${s.lo} to ${s.hi} °F`));
    // The ticks stay inside the key.
    const ramp = (await legend.locator(".lake-legend-ramp").boundingBox())!;
    for (const t of await legend.locator(".lake-legend-ticks > span").all()) {
      const b = (await t.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(ramp.x - 1);
      expect(b.x + b.width).toBeLessThanOrEqual(ramp.x + ramp.width + 1);
    }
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
    await centred(layers.getByRole("button", { name: "Break depth" })).then((b) => b.click());
    await expect(page).toHaveURL(/\/map$/);
    await expect(page.locator("[data-lake-map]")).toHaveAttribute("data-layer", "break");
    await expect(legend).toContainText("Break depth, ft");
    // Fixed steps of 30 ft down to the 150 ft cap; mixed water, or a break deeper than that, is grey.
    await expect(legend.locator(".lake-legend-ramp > span")).toHaveCount(5);
    await expect(legend.locator(".lake-legend-ticks > span")).toHaveText(["0", "30", "60", "90", "120", "150"]);
    await expect(legend).toContainText("Grey: mixed, or no break above 150 ft");
    await expect(page.locator("[data-lake-map] .lake-gl-canvas")).toHaveAttribute("aria-label", /shaded by the modeled depth of the break, in 30 ft steps to 150 ft/);
    await page.waitForTimeout(500);
    await screens(page, "lake-break", [390]);
    await centred(layers.getByRole("button", { name: "Surface temp" })).then((b) => b.click());
    await expect(legend).toContainText("Surface temperature, °F");
  });

  test("tapping the water reads the square under the finger", async ({ page }) => {
    await open(page);
    const map = page.locator("[data-lake-map]");
    await expect(map).toHaveAttribute("data-field", "smooth");
    const chip = map.locator(".lake-reading");
    await expect(chip).toHaveText("Tap the water for a reading");
    // The middle of the lake at about 43.5°N, left of the port labels.
    // The screen's first-load rise moves the map a few pixels; MapLibre would read a tap during it as a drag.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
    const box = (await map.locator(".lake-gl-canvas").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
    await expect(chip).toHaveAttribute("data-reading", "");
    await expect(chip).toHaveText(/^\d+ °F · (break at \d+ ft|mixed, no break|no break above 150 ft)$/);
    await expect(map.locator(".lake-reading-mark")).toHaveCount(1);
    await screens(page, "lake-reading", [390]);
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
    await centred(page.locator("[data-surface-legend]").getByRole("button", { name: "Break depth" })).then((b) => b.click());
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
