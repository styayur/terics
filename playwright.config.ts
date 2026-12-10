import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173";
const useLocalServer = baseURL.startsWith("http://127.0.0.1:4173");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  timeout: useLocalServer ? 30_000 : 90_000,
  expect: { timeout: useLocalServer ? 5_000 : 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["line"]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: useLocalServer
    ? {
        command: "npm run build && npm run preview",
        url: "http://127.0.0.1:4173",
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    : undefined,
});
