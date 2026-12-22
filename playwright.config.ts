import { defineConfig, devices } from "@playwright/test";

// Default (local): the Next dev server on 3123, with /api/* proxied to the Worker on 8787.
// E2E_STATIC=1 (CI): the Worker alone on 3124, serving the static build in out/ — the same thing Cloudflare runs.
const STATIC = !!process.env.E2E_STATIC;
const base = STATIC ? "http://localhost:3124" : "http://localhost:3123";
const worker = { command: "mkdir -p out && touch out/index.html && npm run worker:migrate:local && npm run worker:dev", url: "http://127.0.0.1:8787/", reuseExistingServer: true, timeout: 180_000, ignoreHTTPSErrors: true };

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: { baseURL: base, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: STATIC
    ? { command: "npm run worker:migrate:local && npx wrangler dev -c worker/wrangler.jsonc --local --port 3124", url: base, reuseExistingServer: false, timeout: 180_000 }
    : [worker, { command: "npx next dev -H 127.0.0.1 -p 3123", url: "http://localhost:3123", reuseExistingServer: true, timeout: 180_000 }],
});
