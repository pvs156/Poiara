/**
 * The frozen tests with every stream filled in (see ./README.md). Started by
 * tests/v1/foundation/filledStreams.test.ts, or by hand:
 *   npx vitest run --config tests/v1/_kit/filled/vitest.config.ts
 * It runs the foundation suite and the older build pack tests (the only older unit tests the stand-ins reach).
 * POIARA_FILLED_ALL=1 runs every unit test this way; that takes about a minute.
 * Left out: the test that starts this run, and the tests that only compile C++ (no stream file reaches them).
 */
import { defineConfig } from "vitest/config";
import path from "node:path";
import { ROOT, filledStreams } from "./plugin";

const all = process.env.POIARA_FILLED_ALL === "1";

export default defineConfig({
  root: ROOT,
  plugins: [filledStreams()],
  resolve: { alias: { "@": path.join(ROOT, "src") } },
  test: {
    include: all ? ["tests/**/*.test.ts", "tests/**/*.test.tsx"] : ["tests/v1/foundation/**/*.test.ts", "tests/v1/foundation/**/*.test.tsx", "tests/export/**/*.test.ts"],
    exclude: ["node_modules/**", "tests/v1/foundation/filledStreams.test.ts", "tests/v1/foundation/linkHost.test.ts", "tests/v1/foundation/firmwareHooks.test.ts", "tests/firmware/**"],
    environment: "node",
    testTimeout: 20000,
  },
});
