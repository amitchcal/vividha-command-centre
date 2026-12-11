// Signs in once as the CEO and saves the session for every test.
import { chromium, type FullConfig } from "@playwright/test";

export default async function globalSetup(config: FullConfig) {
  const password = process.env.CC_PASSWORD;
  if (!password) throw new Error("CC_PASSWORD is not set (add it as a GitHub Actions secret)");
  const baseURL = config.projects[0].use.baseURL as string;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${baseURL}/login`);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 });
  await page.context().storageState({ path: "state.json" });
  await browser.close();
}
