// Content flow on the core: write a post, send it for approval, see it in Pending actions, reject it with a reason.
// Reject only: nothing is ever published or sent by the tests.
import { expect, test } from "@playwright/test";
import { openClean, shot, switchUnit } from "./helpers";

test("create → needs approval → pending → reject", async ({ page }) => {
  await switchUnit(page, /Core/);
  const title = `[E2E] Test post ${new Date().toISOString().slice(0, 16)}`;

  await openClean(page, "/content/new");
  await page.selectOption('select[name="channel"]', "linkedin");
  await page.fill('input[name="title"]', title);
  await page.fill('textarea[name="body"]', "Automated end-to-end test. This post is rejected by the test and never published.");
  await page.selectOption('select[name="status"]', "needs_approval");
  await page.getByRole("button", { name: "Save post" }).click();
  await expect(page.locator(".flash-ok")).toContainText("Post saved");
  const url = page.url();
  await expect(page.locator(".st")).toContainText(/approval/i);
  await shot(page, "flow-1-saved");

  await openClean(page, "/pending");
  await expect(page.getByText(title)).toBeVisible();
  await shot(page, "flow-2-pending");

  await page.goto(url);
  await page.fill('input[name="reason"]', "E2E test: rejected automatically");
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.locator(".flash-ok")).toContainText("Rejected");
  await expect(page.locator(".st")).toContainText(/reject/i);
  await shot(page, "flow-3-rejected");

  await openClean(page, "/pending");
  await expect(page.getByText(title)).toHaveCount(0);

  // Clean up: rejected test items are deleted, so they never clutter the demo (UX review M4).
  await page.goto(url);
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".flash-ok")).toContainText("Deleted");
});

test("reject without a reason is refused", async ({ page }) => {
  await switchUnit(page, /Core/);
  await openClean(page, "/content/new");
  await page.selectOption('select[name="channel"]', "linkedin");
  await page.fill('input[name="title"]', `[E2E] Reason check ${Date.now()}`);
  await page.fill('textarea[name="body"]', "Automated end-to-end test.");
  await page.selectOption('select[name="status"]', "needs_approval");
  await page.getByRole("button", { name: "Save post" }).click();
  await expect(page.locator(".flash-ok")).toContainText("Post saved");
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.locator(".flash-err")).toContainText("reason");
  await page.fill('input[name="reason"]', "E2E cleanup");
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.locator(".flash-ok")).toContainText("Rejected");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".flash-ok")).toContainText("Deleted");
});

test("new post: channel change resets the type", async ({ page }) => {
  await switchUnit(page, /Core/);
  await openClean(page, "/content/new");
  await expect(page.locator('select[name="channel"]')).toHaveValue("linkedin");
  await expect(page.locator('select[name="type"]')).toHaveValue("post");
  await page.selectOption('select[name="channel"]', "youtube");
  await expect(page.locator('select[name="type"]')).toHaveValue("short");
});
