// Week plan (US-29): menu entry, list and the day view with its posting pack. Read-only: uses the seeded
// "[E2E] Sample topic" plan (rejected, so it never shows in Pending) and changes nothing.
import { expect, test } from "@playwright/test";
import { openClean, shot, switchUnit } from "./helpers";

test("week plan: menu, list and day view", async ({ page }) => {
  await switchUnit(page, /Core/);
  await expect(page.locator("nav.nav a", { hasText: /^Week plan$/ })).toBeVisible();
  await openClean(page, "/week");
  await expect(page.locator("h1")).toContainText("Week");
  await page.locator("a", { hasText: "2026-12-02" }).first().click();
  await expect(page.locator("h2", { hasText: "Day 1" })).toBeVisible();
  await expect(page.locator(".copy-block").first()).toBeVisible();
  await expect(page.locator("body")).toContainText("Video script and scene prompts");
  await expect(page.locator("body")).toContainText("Approve first");
  await expect(page.locator("button", { hasText: "Approve whole week" })).toHaveCount(0);
  await shot(page, "week-plan");
});

test("pending: week items are not listed one by one", async ({ page }) => {
  await openClean(page, "/pending");
  await expect(page.locator("body")).not.toContainText("[E2E] Sample short");
});
