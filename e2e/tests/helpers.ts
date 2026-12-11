import { expect, type Page } from "@playwright/test";

// Fails on any server error page or database warning, and on console errors from our own code.
export async function openClean(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const res = await page.goto(path);
  expect(res?.status(), `${path} HTTP status`).toBeLessThan(400);
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("Database not reachable");
  await expect(page.locator("body")).not.toContainText("This page could not be found");
  expect(errors, `${path} page errors`).toEqual([]);
}

export async function switchUnit(page: Page, label: RegExp) {
  await page.goto("/");
  const select = page.locator('form.brand-switch select[name="brand"]');
  const value = await select.locator("option", { hasText: label }).first().getAttribute("value");
  // Switches on change (server action POST); wait for it before checking, or a reload can beat the cookie.
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.status() < 400, { timeout: 20_000 }),
    select.selectOption(value!),
  ]);
  await expect(page.locator('form.brand-switch select[name="brand"]')).toHaveValue(value!);
  await page.reload();                         // the choice must survive a reload (cookie)
  await expect(page.locator('form.brand-switch select[name="brand"]')).toHaveValue(value!);
}

export const shot = (page: Page, name: string) => page.screenshot({ path: `screens/${name}.png`, fullPage: true });
