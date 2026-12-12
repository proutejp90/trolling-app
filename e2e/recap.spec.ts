/**
 * The trip recap (docs/VOICE-AND-RECAP.md, part 2). The run has no AI key, so a recap is either answered by the test
 * (on the End trip screen) or stored in the database first (in trip history), as the server would have stored it.
 */
import { createSign, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { KEY_DIR } from "./global-setup";
import { screens } from "./screens";

const PROJECT = "https://e2e.supabase.test";
const NOW = "2026-10-14T14:00:00Z";
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function signIn(page: Page, user: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = `${b64({ alg: "ES256", kid: "e2e", typ: "JWT" })}.${b64({ iss: `${PROJECT}/auth/v1`, aud: "authenticated", role: "authenticated", sub: user.id, email: user.email, exp })}`;
  const sig = createSign("SHA256").update(body).sign({ key: readFileSync(join(KEY_DIR, "e2e-private.pem"), "utf8"), dsaEncoding: "ieee-p1363" });
  const session = { access_token: `${body}.${sig.toString("base64url")}`, refresh_token: "e2e-refresh", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: NOW } };
  await page.addInitScript((s) => localStorage.setItem("sb-e2e-auth-token", JSON.stringify(s)), session);
}

const facts = {
  port: "Ludington", date: "2026-10-14", hours: 3, passes: 3, hits: 2, landed: 1, lost: 1, landed_by_species: [{ species: "chinook", landed: 1 }],
  first_hit: "7:40 AM", last_hit: "8:50 AM", best_hour: { label: "8 AM", hits: 1 },
  groups: [
    { key: "lure:Green glow Magnum spoon", kind: "lure", label: "Green glow Magnum spoon", minutes: 100, passes: 2, hits: 2, hits_per_hour: 1.2 },
    { key: "line:Starboard rigger", kind: "line", label: "Starboard rigger", minutes: 90, passes: 1, hits: 0, hits_per_hour: 0 },
  ],
  worked: ["lure:Green glow Magnum spoon"], did_not: ["line:Starboard rigger"], min_minutes: 45, conditions: null,
  probes: { readings: 0, break_ft: null }, plan: null, earlier_at_port: { trips: 0, passes: 0, hits: 0 },
};
const fields = {
  headline: "Green glow on the port side", summary: "2 hits and 1 landed in 3 hours at Ludington.",
  worked: [{ text: "The Green glow Magnum spoon took 2 hits.", facts_used: ["lure:Green glow Magnum spoon"] }],
  did_not: [{ text: "The starboard rigger ran 90 minutes with no hit.", facts_used: ["line:Starboard rigger"] }],
  against_plan: "", next_time: [],
};

test.describe.configure({ mode: "serial" });

test.describe("trip recap", () => {
  let db: pg.Client;
  const angler = { id: randomUUID(), email: "e2e-recap@example.com" };
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/conditions" });
    await db.connect();
    await db.query("delete from auth.users where email = $1", [angler.email]);
    await db.query("insert into auth.users (id, email) values ($1, $2)", [angler.id, angler.email]);
    await db.query("insert into public.angler_choices (user_id, improve_app, privacy_version_seen, answered_at) values ($1, 'no', 'test', now())", [angler.id]);
  });
  test.afterAll(async () => { await db.query("delete from auth.users where email = $1", [angler.email]); await db.end(); });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.route(`${PROJECT}/**`, (route) => route.fulfill({ status: 500, body: "{}" }));
    await signIn(page, angler);
    await page.addInitScript(() => { localStorage.setItem("last-port", "Ludington"); localStorage.setItem("fathom-hands-free", "off"); });
  });

  test("ending a trip offline shows the plain summary at once; the recap is asked for, and added, once the trip reaches the server", async ({ page, context }) => {
    await db.query("delete from public.trips where user_id = $1", [angler.id]);
    const asked: string[] = [];
    await page.route("**/api/recap", async (route) => {
      asked.push(route.request().method());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ recap: { trip_id: "x", fields, facts, notes: ["Birds off the point"], edited: false, vote: null } }) });
    });
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await page.getByRole("group", { name: "Water clarity" }).getByText("Clear", { exact: true }).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "End trip" }).click();
    await page.getByRole("dialog", { name: "End trip" }).getByRole("button", { name: "End trip" }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    await expect(page.locator("[data-recap]")).toHaveCount(0);
    expect(asked).toEqual([]);
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator("[data-recap-headline]")).toHaveText("Green glow on the port side", { timeout: 30_000 });
    expect(asked).toEqual(["POST"]);
    await expect(page.locator("[data-recap]")).toContainText("What did not");
    await expect(page.locator("[data-recap-notes]")).toHaveText("Birds off the point");
    await screens(page, "recap-end-trip", [390]);
  });

  test("with no recap to be had (no AI here), the End trip screen keeps its plain summary and shows no AI text", async ({ page }) => {
    await db.query("delete from public.trips where user_id = $1", [angler.id]);
    await page.goto("/log");
    await page.getByRole("button", { name: "Start a trip" }).click();
    await page.getByRole("group", { name: "Water clarity" }).getByText("Clear", { exact: true }).click();
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "End trip" }).click();
    await page.getByRole("dialog", { name: "End trip" }).getByRole("button", { name: "End trip" }).click();
    await expect(page.getByRole("heading", { name: "Trip ended" })).toBeVisible();
    await expect(page.locator("[data-recap-loading]")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator("[data-recap]")).toHaveCount(0);
  });

  test("in trip history: the recap shows; thumbs, an edit and a delete are kept; sharing leaves lure names and times off by default", async ({ page }) => {
    await db.query("delete from public.trips where user_id = $1", [angler.id]);
    const trip = (await db.query(`insert into public.trips (user_id, port_id, started_at, ended_at, lines) select $1, id, '2026-10-14T11:00:00Z', '2026-10-14T14:00:00Z', '["Port rigger"]' from public.ports where name = 'Ludington' returning id`, [angler.id])).rows[0].id;
    await db.query(`insert into public.passes (trip_id, line_name, started_at, ended_at, lure_type, lure_depth_ft, speed_mph, outcome, hit_at) values ($1, 'Port rigger', '2026-10-14T11:00:00Z', '2026-10-14T11:40:00Z', 'spoon', 60, 2.5, 'landed', '2026-10-14T11:40:00Z')`, [trip]);
    await db.query("insert into public.trip_recaps (trip_id, fields, facts, prompt_version, model, passed_checks) values ($1, $2, $3, 'test', 'test-model', true)", [trip, JSON.stringify(fields), JSON.stringify(facts)]);
    await page.goto("/log");
    await page.getByRole("button", { name: "Open this trip" }).click();
    const card = page.locator("[data-recap]");
    await expect(card.locator("[data-recap-headline]")).toHaveText("Green glow on the port side");
    await expect(card).toContainText("Written by AI from this trip's log");
    for (const b of await card.getByRole("button").all()) expect((await b.boundingBox())!.height, (await b.getAttribute("aria-label")) ?? (await b.textContent()) ?? "").toBeGreaterThanOrEqual(44);
    await screens(page, "recap-history", [390]);

    await card.getByRole("button", { name: "This recap helped" }).click();
    await expect(card.getByRole("button", { name: "This recap helped" })).toHaveAttribute("aria-pressed", "true");
    expect((await db.query("select vote from public.trip_recaps where trip_id = $1", [trip])).rows[0].vote).toBe("up");

    await card.getByRole("button", { name: "Share" }).click();
    const share = page.locator("[data-recap-share]");
    await expect(share.getByLabel("Include lure names")).not.toBeChecked();
    await expect(share.getByLabel("Include times")).not.toBeChecked();
    await expect(share).toContainText("Never where you fished.");
    await share.getByRole("button", { name: "Cancel" }).click();

    await card.getByRole("button", { name: "Edit" }).click();
    const edit = page.locator("[data-recap-edit]");
    await edit.getByLabel("Headline").fill("My own headline");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("[data-recap-headline]")).toHaveText("My own headline");
    await expect(page.locator("[data-recap]")).toContainText("Edited by you");
    expect((await db.query("select fields->>'headline' as h, edited_by_angler from public.trip_recaps where trip_id = $1", [trip])).rows[0]).toEqual({ h: "My own headline", edited_by_angler: true });

    await page.locator("[data-recap]").getByRole("button", { name: "Delete" }).click();
    await page.getByRole("group", { name: /^Delete this recap\?/ }).getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText("Recap deleted.")).toBeVisible();
    expect((await db.query("select deleted, fields from public.trip_recaps where trip_id = $1", [trip])).rows[0]).toEqual({ deleted: true, fields: null });
  });

  test("recaps can be turned off in My data", async ({ page }) => {
    await page.goto("/log");
    await page.getByRole("button", { name: "My data" }).click();
    const setting = page.locator("[data-recap-setting]");
    await expect(setting.getByRole("switch")).toBeChecked();
    await setting.getByRole("switch").click();
    await expect.poll(async () => (await db.query("select recaps from public.angler_choices where user_id = $1", [angler.id])).rows[0].recaps).toBe("off");
  });
});
