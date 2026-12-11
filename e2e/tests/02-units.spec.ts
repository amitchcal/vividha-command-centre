// Child units: switched-off modules are greyed with "Next phase" and open the Next-phase panel. Ends back on the core.
import { expect, test } from "@playwright/test";
import { openClean, shot, switchUnit } from "./helpers";

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await switchUnit(page, /Core/);
  await page.close();
});

const UNITS: [RegExp, string, string[]][] = [
  [/AccelSmith/, "accelsmith", ["Channels", "Competitors", "Media"]],
  [/Affiqube/, "affiqube", ["Channels", "Competitors"]],
];

test("accelpro: child unit with every module on", async ({ page }) => {
  await switchUnit(page, /AccelPro/);
  await expect(page.locator(".unit-kind")).toContainText("Child unit");
  await expect(page.locator("nav.nav .t-next")).toHaveCount(0);
  await openClean(page, "/competitors");
  await expect(page.locator(".next-phase")).toHaveCount(0);
  await shot(page, "accelpro-competitors");
});

for (const [label, slug, off] of UNITS) {
  test(`${slug}: switched-off modules show Next phase`, async ({ page }) => {
    await switchUnit(page, label);
    await expect(page.locator(".unit-kind")).toContainText("Child unit");
    for (const m of off) await expect(page.locator("nav.nav a.off", { hasText: m })).toContainText("Next phase");
    await expect(page.locator("nav.nav a", { hasText: /^Content$/ })).not.toHaveClass(/off/);
    await shot(page, `${slug}-home`);
  });

  test(`${slug}: opening a switched-off module shows the Next-phase panel`, async ({ page }) => {
    await switchUnit(page, label);
    await openClean(page, "/competitors");
    await expect(page.locator(".next-phase")).toBeVisible();
    await expect(page.locator("h1")).toContainText("not switched on");
    await shot(page, `${slug}-next-phase`);
  });
}
