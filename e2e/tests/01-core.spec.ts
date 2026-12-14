// Core unit: every page opens cleanly, every module is on, and a full-page screenshot is kept for the UX review.
import { expect, test } from "@playwright/test";
import { openClean, shot, switchUnit } from "./helpers";

const PAGES: [string, string][] = [
  ["/", "home"], ["/pending", "pending"], ["/reports", "reports"], ["/content", "content"], ["/content/new", "new-post"],
  ["/media", "media"], ["/channels", "channels"], ["/competitors", "competitors"], ["/agents", "agents"],
  ["/activity", "activity"], ["/health", "health"],
  ["/d/marketing", "division-marketing"], ["/d/sales", "division-sales"], ["/d/support", "division-support"], ["/d/finance", "division-finance"],
];

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await switchUnit(page, /Core/);
  await page.close();
});

test("unit switcher lists the core first, then the child units", async ({ page }) => {
  await page.goto("/");
  const options = page.locator('form.brand-switch select[name="brand"] option');
  await expect(options.first()).toContainText("Vividha Enterprise · Core");
  const texts = await options.allTextContents();
  for (const t of ["AccelPro", "AccelSmith", "Affiqube"]) expect(texts.some((x) => x.includes(t)), `${t} in the switcher`).toBe(true);
  await expect(page.locator(".unit-kind")).toContainText("Core");
});

test("core: no module is marked Next phase", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("nav.nav .t-next")).toHaveCount(0);
  for (const m of ["Content", "New post", "Media", "Channels", "Competitors", "Agents", "Activity", "Health"]) {
    await expect(page.locator("nav.nav a", { hasText: new RegExp(`^${m}`) }).first()).toBeVisible();
  }
});

for (const [path, name] of PAGES) {
  test(`core page opens cleanly: ${path}`, async ({ page }) => {
    await openClean(page, path);
    await shot(page, `core-${name}`);
  });
}

test("competitors page shows the tracked list", async ({ page }) => {
  await openClean(page, "/competitors");
  await expect(page.locator(".comp-row input[name^='url_']").first()).toHaveValue(/^https?:\/\//);
  await expect(page.locator("p.muted.small", { hasText: "tracked ·" })).toBeVisible();
});

test("reports stay out of Pending actions and appear on Reports", async ({ page }) => {
  await openClean(page, "/pending");
  const table = page.locator("table.pending");   // absent when nothing is waiting
  if (await table.count()) await expect(table).not.toContainText("internal");
  await openClean(page, "/reports");
  await expect(page.locator("h1")).toContainText("Reports");
});

test("home pending panel is readable: item column is wide", async ({ page }) => {
  await openClean(page, "/");
  const cell = page.locator("table.pending.compact td.item").first();
  if (await cell.count()) expect((await cell.boundingBox())!.width).toBeGreaterThan(250);
});

test("scheduled jobs have Send now buttons (not clicked: they start real agent runs)", async ({ page }) => {
  await openClean(page, "/reports");
  await expect(page.getByRole("button", { name: "Send weekly report now" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send competitor brief now" })).toBeVisible();
  await openClean(page, "/competitors");
  await expect(page.getByRole("button", { name: "Send brief now" })).toBeVisible();
});
