/**
 * A sign-in that failed, and sign-in inside another app's browser (docs/ACCOUNTS-PRIVACY.md, Sign-in). The addresses
 * are the ones Supabase sends anglers back to; nothing here reaches it.
 */
import { expect, test, type Page } from "@playwright/test";
import { SEEN_SETUP } from "./seen-setup";

test.use({ storageState: SEEN_SETUP });

const TIMED_OUT = "?error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired";
const notice = (page: Page) => page.locator("[data-signin-return]");
const FB = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/489.0.0.60.109;FBDV/iPhone15,2;FBSN/iOS;FBSV/18.1]";

test("a Google sign-in that timed out lands on Home with the app's own words, a clean address and Try again", async ({ page }) => {
  await page.goto(`/${TIMED_OUT}`);
  await expect(notice(page)).toHaveAttribute("data-signin-return", "timed_out");
  await expect(notice(page)).toHaveAttribute("role", "alert");
  await expect(notice(page)).toContainText("Sign-in timed out");
  await expect(notice(page)).toContainText("Nothing is wrong with your account");
  await expect(notice(page)).not.toContainText("OAuth");
  await expect(notice(page).locator("svg")).toHaveCount(1);
  expect(new URL(page.url()).search).toBe("");
  // A reload does not bring it back.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("Try again opens the sign-in screen; Close puts the notice away", async ({ page }) => {
  await page.goto(`/${TIMED_OUT}`);
  await notice(page).getByRole("button", { name: "Close" }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.goto(`/${TIMED_OUT}`);
  await notice(page).getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/log$/);
  await expect(page.getByRole("heading", { name: "Sign in to log" })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("an email link that has run out says so on the log, keeps the rest of the address, and leaves the sign-in form", async ({ page }) => {
  await page.goto("/log?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
  await expect(notice(page)).toContainText("That link has run out");
  expect(new URL(page.url()).search + new URL(page.url()).hash).toBe("");
  await notice(page).getByRole("button", { name: "Try again" }).click();
  await expect(notice(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
});

test("the rest of the address stays when the error is taken out", async ({ page }) => {
  await page.goto("/weather?port=ludington&error=server_error&error_code=unexpected_failure&error_description=x");
  await expect(notice(page)).toContainText("Couldn't sign you in");
  expect(new URL(page.url()).search).toBe("?port=ludington");
});

for (const theme of ["night", "day", "red"] as const) {
  test(`${theme}: the notice sits under the top bar inside the page, and its buttons are 48px`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto(`/${TIMED_OUT}`);
    const box = (await notice(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(12);
    expect(box.x + box.width).toBeLessThanOrEqual(390 - 12);
    for (const b of await notice(page).locator("a, button").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    expect(await page.locator(".wl-btn-primary:visible").count()).toBeLessThanOrEqual(1);
  });
}

test.describe("inside Facebook's browser", () => {
  test.use({ userAgent: FB });
  test("the log's sign-in offers the email link, says why, and has no Google button", async ({ page }) => {
    await page.goto("/log");
    await expect(page.getByRole("heading", { name: "Sign in to log" })).toBeVisible();
    await expect(page.locator("[data-in-app]")).toContainText("You're in Facebook's browser, where Google sign-in doesn't work. Use the email link below.");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  });
});

test("in an ordinary browser Continue with Google is there and the note is not", async ({ page }) => {
  await page.goto("/log");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.locator("[data-in-app]")).toHaveCount(0);
});
