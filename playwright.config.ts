import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: { baseURL: "http://localhost:3123", ...devices["Desktop Chrome"] },
  webServer: { command: "npx next dev -H 127.0.0.1 -p 3123", url: "http://localhost:3123", reuseExistingServer: true, timeout: 180_000 },
});
