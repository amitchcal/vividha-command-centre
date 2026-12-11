// Sign-in gate: signed-out visitors go to the login page; a wrong password is refused.
import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("signed-out visitor is sent to sign in", async ({ page }) => {
  await page.goto("/pending");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator("h1")).toContainText("sign in");
});

test("wrong password is refused", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="password"]', "definitely-not-the-password");
  await page.click('button[type="submit"]');
  await expect(page.getByText("Wrong password.")).toBeVisible();
});
