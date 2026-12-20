import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };

describe("repo hygiene", () => {
  it("never tracks wrangler's local state or build output (local D1 can hold real emails)", () => {
    const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n").filter((f) => /(^|\/)\.wrangler(-dry)?\//.test(f));
    expect(tracked).toEqual([]);
  });

  it("the dev server runs on a port the local Worker accepts posts from", () => {
    const port = pkg.scripts.dev.match(/-p (\d+)/)?.[1];
    expect(port).toBeDefined();
    expect(pkg.scripts["worker:dev"]).toContain(`http://localhost:${port}`);
    expect(pkg.scripts["worker:dev"]).toContain(`http://127.0.0.1:${port}`);
  });

  it("deploy skips with a notice while the D1 id is still the placeholder", () => {
    const wf = readFileSync(".github/workflows/deploy.yml", "utf8");
    expect(wf).toContain("REPLACE_AFTER_wrangler_d1_create");
    expect(wf).toMatch(/D1 database id not set/);
  });

  it("the toolchain script makes the install folder before installing arduino-cli (CI machines don't have it)", () => {
    const sh = readFileSync("scripts/setup-toolchain.sh", "utf8");
    const mk = sh.indexOf('mkdir -p "$HOME/.local/bin"');
    expect(mk).toBeGreaterThan(-1);
    expect(mk).toBeLessThan(sh.indexOf("install.sh"));
  });

  it("the deploy job checks out the whole repo once (a partial checkout leaves npm without its lock file)", () => {
    const wf = readFileSync(".github/workflows/deploy.yml", "utf8");
    const deploy = wf.slice(wf.indexOf("\n  deploy:"));
    expect(deploy).not.toContain("sparse-checkout");
    expect(deploy.match(/actions\/checkout@/g)?.length).toBe(1);
  });

  it("test and dev Workers keep remote bindings off (CI has no Cloudflare token; Workers AI would need one)", () => {
    const pw = readFileSync("playwright.config.ts", "utf8");
    const cmds = [...pw.matchAll(/wrangler dev[^"]*/g)].map((m) => m[0]);
    expect(cmds.length).toBeGreaterThan(0);
    for (const c of cmds) expect(c).toMatch(/ --local\b/);
    expect(pkg.scripts["worker:dev"]).toMatch(/ --local\b/);
  });
  it("DEPLOY.md says passkeys are tied to the site's host", () => {
    expect(readFileSync("DEPLOY.md", "utf8")).toMatch(/passkeys? .*tied to the (site's )?host/i);
  });

  it("DEPLOY.md gives the secret command with the Worker's config", () => {
    expect(readFileSync("DEPLOY.md", "utf8")).toContain("npx wrangler secret put ANTHROPIC_API_KEY -c worker/wrangler.jsonc");
  });
});
