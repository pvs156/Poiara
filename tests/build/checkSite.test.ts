/** scripts/check-site.ts: after each deploy, and every hour. */
import { readFileSync, readdirSync } from "node:fs";
import { expect, it, describe } from "vitest";
import { checkHealth, checkRelease, siteUrl } from "../../scripts/check-site";
import { SITE_URL as LIVE } from "@/site";

const SITE = "https://poiara.example.workers.dev";
const good: Record<string, [number, string]> = {
  "/": [200, "<title>Poiara</title>"], "/make": [200, "<title>Poiara</title>"], "/privacy": [200, "<title>Privacy and terms: Poiara</title>"],
  "/api/me": [200, "{}"], "/firmware/manifest.json": [200, `{"version":"1"}`], "/version.json": [200, `{"release":"abc"}`], "/api/health": [200, `{"status":"ok"}`],
};
const site = (change: Record<string, [number, string]> = {}, headers: Record<string, string> = { "content-security-policy": "default-src 'self'" }) =>
  (async (url: string) => {
    const [status, body] = { ...good, ...change }[new URL(url).pathname]!;
    return new Response(body, { status, headers });
  }) as typeof fetch;

describe("after a deploy", () => {
  it("is content with a site that answers with the new release", async () => {
    expect(await checkRelease(SITE, "abc", site())).toEqual([]);
  });
  it.each([
    ["a page is gone", { "/make": [404, "no"] }, /\/make: answered 404/],
    ["the API is down", { "/api/me": [503, "{}"] }, /\/api\/me: answered 503/],
    ["the firmware is missing", { "/firmware/manifest.json": [200, "<html>"] }, /manifest\.json: isn't JSON/],
    ["the old release is still there", { "/version.json": [200, `{"release":"old"}`] }, /version\.json: is release old, not abc/],
  ] as [string, Record<string, [number, string]>, RegExp][])("says so when %s", async (_, change, says) => {
    expect((await checkRelease(SITE, "abc", site(change))).join("\n")).toMatch(says);
  });
  it("says so when the content policy is not sent, and when nothing answers", async () => {
    expect((await checkRelease(SITE, "abc", site({}, {}))).join("\n")).toMatch(/Content-Security-Policy/);
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect((await checkRelease(SITE, "abc", down)).join("\n")).toMatch(/\/make: no answer/);
  });
});

describe("every hour", () => {
  it("passes on ok, and names the area otherwise", async () => {
    expect(await checkHealth(SITE, site())).toEqual([]);
    expect(await checkHealth(SITE, site({ "/api/health": [503, `{"status":"degraded","areas":["model"]}`] }))).toEqual(["/api/health: degraded (model)"]);
    expect(await checkHealth(SITE, site({ "/api/health": [500, "oops"] }))).toEqual(["/api/health: answered 500"]);
  });
});

describe("where the site is", () => {
  it("is SITE_URL, or else the account's workers.dev address", async () => {
    expect(await siteUrl({ SITE_URL: "https://poiara.example/" })).toBe("https://poiara.example");
    const api = (async (url: string, init: RequestInit) => {
      expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/workers/subdomain");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer tok");
      return Response.json({ result: { subdomain: "example" } });
    }) as typeof fetch;
    expect(await siteUrl({ CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "tok" }, api)).toBe(SITE);
  });
  it("is nowhere before the owner has set Cloudflare up, and an error says what to set", async () => {
    expect(await siteUrl({})).toBeNull();
    const refused = (async () => Response.json({ success: false }, { status: 403 })) as typeof fetch;
    await expect(siteUrl({ CLOUDFLARE_ACCOUNT_ID: "acc", CLOUDFLARE_API_TOKEN: "tok" }, refused)).rejects.toThrow(/SITE_URL/);
  });
});

describe("the workflows", () => {
  const deploy = readFileSync(".github/workflows/deploy.yml", "utf8");
  const health = readFileSync(".github/workflows/health.yml", "utf8");
  it("a deploy ends with the check, for this commit", () => {
    expect(deploy.indexOf("scripts/check-site.ts release")).toBeGreaterThan(deploy.indexOf("wrangler deploy -c"));
  });
  it("the health check runs once an hour at most, needs no secret and can only read", () => {
    expect(health.match(/cron: "(.*)"/)?.[1]).toMatch(/^\d+ \* \* \* \*$/);
    expect(health).not.toContain("secrets.");
    expect(health).toMatch(/permissions:\n {2}contents: read\n/);
  });
  it("the health check always has an address to look at: the site's own", () => {
    expect(health).toContain(`SITE_URL: \${{ vars.SITE_URL || '${LIVE}' }}`);
  });
  it("a release waits for the owner, and nothing but the deploy job can have the Cloudflare secrets", () => {
    const at = deploy.indexOf("\n  deploy:");
    expect(deploy.slice(at)).toMatch(/\n {4}environment: production\n/);
    expect(deploy.slice(0, at)).not.toMatch(/secrets\.|environment:/);
  });
  it("migrations only add, so the release before still runs on the database after a rollback", () => {
    for (const f of readdirSync("worker/migrations")) {
      const sql = readFileSync(`worker/migrations/${f}`, "utf8").replace(/--.*$/gm, "");
      expect(sql, f).not.toMatch(/\b(DROP|DELETE|RENAME|TRUNCATE|UPDATE)\b(?! CASCADE)/i);
    }
  });
});
