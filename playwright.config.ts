import { defineConfig } from "@playwright/test";
import { SEEN_SETUP } from "./e2e/seen-setup";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  // The admin tests turn rules off and change thresholds, which every other test's recommendations read.
  // So they run alone, after the rest have finished, and at a desktop width: admin is a desktop tool.
  projects: [
    { name: "app", testIgnore: /(admin|port-picker|prices-buy)\.spec\.ts$/ },
    // The port picker tests switch a test lake on and add test ports, which every screen that lists ports would show. They run alone too.
    { name: "lakes", testMatch: /port-picker\.spec\.ts$/, dependencies: ["app"] },
    // The Where to buy tests tie made-up listings to the lures Home recommends, which puts an offer chip on rows other tests measure. Alone too.
    { name: "prices", testMatch: /prices-buy\.spec\.ts$/, dependencies: ["app", "lakes"] },
    { name: "admin", testMatch: /admin\.spec\.ts$/, dependencies: ["app", "lakes", "prices"], use: { viewport: { width: 1440, height: 900 } } },
  ],
  reporter: "list",
  // The service worker is off for every test but the one that opens the app offline: it answers from its own copies, which would hide what a test is checking.
  use: { baseURL: "http://localhost:3210", viewport: { width: 390, height: 844 }, trace: "off", serviceWorkers: "block", storageState: SEEN_SETUP },
  // The app runs against the autumn fixtures with the clock pinned to them. `npm run test:e2e` loads the cache first.
  webServer: {
    command: "npm run start -- -p 3210", url: "http://localhost:3210", reuseExistingServer: false, timeout: 60_000,
    env: { FIXTURES: "replay:autumn", FIXED_NOW: "2026-10-14T14:00:00Z", DEV_GALLERY: "1", DATABASE_URL: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" },
  },
});
