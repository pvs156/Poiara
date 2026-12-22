import { defineConfig, devices } from "@playwright/test";
import { portsFor } from "./tests/e2e/v1/ports";

// The V1 streams' end-to-end runs: each stream gets its own Next dev server and its own local Worker, on the ports
// in tests/e2e/v1/ports.ts, so ten worktrees can run at once. It never reuses a server that is already running.
//
//   Your spec only:   POIARA_STREAM=<id> npx playwright test -c playwright.v1.config.ts tests/e2e/v1/<id>.spec.ts
//   The whole suite:  POIARA_STREAM=<id> npx playwright test -c playwright.v1.config.ts
//
// Never run `npm run e2e` or `npm run dev` in a stream worktree (ports 3123 and 8787 are shared), and never use 3150.
const { web, worker, inspector } = portsFor(process.env.POIARA_STREAM);
const base = `http://localhost:${web}`;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  use: { baseURL: base, ...devices["Desktop Chrome"] },
  webServer: [
    {
      command: `mkdir -p out && touch out/index.html && npm run worker:migrate:local && npx wrangler dev -c worker/wrangler.jsonc --local --port ${worker} --inspector-port ${inspector} --var ALLOWED_ORIGINS:http://localhost:${web},http://127.0.0.1:${web}`,
      url: `http://127.0.0.1:${worker}/`,
      reuseExistingServer: false,
      timeout: 180_000,
      ignoreHTTPSErrors: true,
    },
    {
      command: `npx next dev -H 127.0.0.1 -p ${web}`,
      env: { POIARA_WORKER_PORT: String(worker) },
      url: base,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
