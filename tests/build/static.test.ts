import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

// Slow (a full `next build`), so opt in: STATIC_BUILD_TEST=1 npx vitest run tests/build/static.test.ts
describe.skipIf(!process.env.STATIC_BUILD_TEST)("static export", () => {
  it("builds plain files for / and /make, with no server routes", () => {
    const r = spawnSync("npm", ["run", "build"], { encoding: "utf8", timeout: 600_000 });
    expect(r.status, (r.stdout + r.stderr).slice(-3000)).toBe(0);
    expect(existsSync("out/index.html")).toBe(true);
    expect(existsSync("out/make.html")).toBe(true);
    expect(existsSync("out/api")).toBe(false);
    expect(readFileSync("out/index.html", "utf8")).toContain("Print something");
  }, 620_000);
});
