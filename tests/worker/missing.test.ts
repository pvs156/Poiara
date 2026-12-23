/** A file that isn't there: during a release an old page can ask for one, and the answer must not be kept. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import worker from "../../worker/src/index";
import { call, env } from "./http";

const YEAR = "public, max-age=31536000, immutable";
/** Cloudflare's files: /a.js and the 404 page exist. _headers puts the year on everything under /_next/static. */
const ASSETS = {
  fetch: vi.fn(async (req: Request | URL | string) => {
    const { pathname } = new URL(req instanceof Request ? req.url : req);
    if (pathname === "/404") return new Response("<h1>Not here</h1>", { headers: { "content-type": "text/html", "content-security-policy": "default-src 'self'", "cache-control": "public, max-age=0" } });
    return new Response(pathname === "/_next/static/a.js" ? "js" : null, { status: pathname === "/_next/static/a.js" ? 200 : 404, headers: { "cache-control": YEAR } });
  }),
} as never;
const get = (path: string) => worker.fetch(call(path), env(undefined, { ASSETS }), {} as never);

it("gets the 404 page, never kept by a browser, whatever the folder", async () => {
  for (const path of ["/_next/static/gone.js", "/nope"]) {
    const r = await get(path);
    expect(r.status).toBe(404);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("content-security-policy")).toBe("default-src 'self'");
    expect(await r.text()).toContain("Not here");
  }
});
it("a file that is there is passed on as it is", async () => {
  const r = await get("/_next/static/a.js");
  expect([r.status, r.headers.get("cache-control")]).toEqual([200, YEAR]);
});
it("Cloudflare hands misses to the Worker instead of answering them itself, with the file's year on them", () => {
  expect(readFileSync("worker/wrangler.jsonc", "utf8")).toMatch(/"not_found_handling": "none"/);
});
