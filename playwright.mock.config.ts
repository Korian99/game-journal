import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e/mocked",
  timeout: 30000,
  // Playwright's default is half the CPU cores (2 on GitHub's 4-core runner).
  // The tests barely use the CPU while they wait on the page, so CI uses every
  // core and local runs use three quarters, leaving room for the editor.
  workers: process.env.CI ? "100%" : "75%",
  use: {
    baseURL: "http://127.0.0.1:3102/tests/browser-fixture/",
    headless: true,
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: "node tests/browser-fixture/server.mjs",
    url: "http://127.0.0.1:3102/tests/browser-fixture/",
    reuseExistingServer: !process.env.CI,
  },
  reporter: "list",
  outputDir: "./test-results/browser-tests",
});
