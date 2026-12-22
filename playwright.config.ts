import { defineConfig } from "@playwright/test";
const proxyUrl = process.env.PLAYWRIGHT_PROXY_FROM_ENV
  ? (process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY)
  : undefined;
const proxy = proxyUrl ? new URL(proxyUrl) : null;
export default defineConfig({
  testDir: "./e2e",
  testIgnore: "**/mocked/**",
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:3000",
    headless: true,
    // GitHub's machines come with Chrome, so nothing has to be installed there.
    channel: process.env.CI ? "chrome" : undefined,
    launchOptions: proxy
      ? {
          proxy: {
            server: proxy.protocol + "//" + proxy.host,
            bypass: "127.0.0.1,localhost",
            ...(proxy.username
              ? {
                  username: decodeURIComponent(proxy.username),
                  password: decodeURIComponent(proxy.password),
                }
              : {}),
          },
        }
      : {},
  },
  webServer: {
    // GitHub has just built the app, so it tests that build.
    command: process.env.CI ? "npm run start" : "npm run dev",
    url: "http://127.0.0.1:3000/login",
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  },
});
