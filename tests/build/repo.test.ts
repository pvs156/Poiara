import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { SITE_URL } from "@/site";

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
  it("the README has the live address, the right port, its pictures, and says that nobody has built one", () => {
    const readme = readFileSync("README.md", "utf8");
    expect(readme).toContain(SITE_URL);
    expect(readme).toContain(`http://localhost:${pkg.scripts.dev.match(/-p (\d+)/)?.[1]}`);
    const pictures = [...readme.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)].map((m) => m[1]);
    expect(pictures.length).toBeGreaterThan(0);
    for (const f of pictures) expect(existsSync(f), f).toBe(true);
    expect(readme).toMatch(/nobody has physically built one yet/i);
    for (const [, dir] of readme.matchAll(/^\| (`[^|]+`) \|/gm)) for (const d of dir.match(/[\w/]+/g)!) expect(existsSync(d), d).toBe(true);
  });
  it("a build needs no network: the typefaces are in the repo", () => {
    const src = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" }).split("\n").filter((f) => /\.(tsx?|css)$/.test(f));
    for (const f of src) expect(readFileSync(f, "utf8"), f).not.toMatch(/next\/font\/google|fonts\.googleapis\.com|fonts\.gstatic\.com/);
  });
  it("letters outside plain Latin use the same typefaces: fonts.css has the names Next gives them", () => {
    const names = [...readFileSync("src/app/layout.tsx", "utf8").matchAll(/^const (\w+) = localFont\(/gm)].map((m) => m[1]);
    const css = readFileSync("src/app/fonts.css", "utf8");
    expect(names.length).toBeGreaterThan(0);
    expect(new Set([...css.matchAll(/font-family: "([^"]+)"/g)].map((m) => m[1]))).toEqual(new Set(names));
    for (const [, f] of css.matchAll(/url\("\.\/([^"]+)"\)/g)) expect(existsSync(`src/app/${f}`), f).toBe(true);
  });
  it("DEPLOY.md says passkeys are tied to the site's host", () => {
    expect(readFileSync("DEPLOY.md", "utf8")).toMatch(/passkeys? .*tied to the (site's )?host/i);
  });

  it("DEPLOY.md warns against rolling back to a release that can't read today's designs", () => {
    const said = readFileSync("DEPLOY.md", "utf8").split("## When something breaks")[1].split("\n## ")[0];
    expect(said).toMatch(/can't read designs made with today's parts/);
    expect(said.indexOf("can't read designs")).toBeLessThan(said.indexOf("wrangler rollback"));
    expect(said).toMatch(/fix forward/i);
  });

  it("DEPLOY.md gives the secret command with the Worker's config", () => {
    expect(readFileSync("DEPLOY.md", "utf8")).toContain("npx wrangler secret put ANTHROPIC_API_KEY -c worker/wrangler.jsonc");
  });
});
