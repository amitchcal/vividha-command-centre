// End-to-end tests against the live Command Centre (US-26). Run by GitHub Actions; the password comes from the CC_PASSWORD secret.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,          // tests share one signed-in session and the business-unit cookie
  workers: 1,
  retries: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "report" }], ["json", { outputFile: "report/results.json" }]],
  use: {
    baseURL: process.env.CC_URL || "https://vividha-command-centre.vercel.app",
    storageState: "state.json",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  globalSetup: "./global-setup.ts",
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
});
