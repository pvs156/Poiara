/** out/_headers: what Cloudflare sends with every file of the site. */
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { headersFile, LINE_LIMIT, pageScripts, writeHeaders } from "../../scripts/write-headers";

const hash = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
/** One rule's headers, by lower-case name. */
const rule = (file: string, path: string) => {
  const block = file.split("\n\n").find((b) => b.split("\n").includes(path))!;
  const lines = block.split("\n").filter((l) => l.startsWith("  "));
  return { off: lines.filter((l) => l.startsWith("  ! ")).map((l) => l.slice(4)), on: Object.fromEntries(lines.filter((l) => !l.startsWith("  ! ")).map((l) => [l.slice(2, l.indexOf(":")).toLowerCase(), l.slice(l.indexOf(":") + 2)])) };
};
const csp = (value: string) => Object.fromEntries(value.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));

describe("the headers", () => {
  const file = headersFile({ "/": ["one()", "two()"], "/make": ["three()"] });
  const page = csp(rule(file, "/").on["content-security-policy"]);

  it("a page runs its own scripts only, and nobody can frame it", () => {
    expect(page["script-src"]).toEqual(["'self'", hash("one()"), hash("two()")]);
    expect(page["frame-ancestors"]).toEqual(["'none'"]);
    expect(page["object-src"]).toEqual(["'none'"]);
    expect(page["base-uri"]).toEqual(["'none'"]);
    expect(page["connect-src"]).toEqual(["'self'"]);
    expect(rule(file, "/*").on).toMatchObject({ "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin" });
  });
  it("each page has one policy, with no other page's scripts, and the rule for every address has none to join to it", () => {
    expect(csp(rule(file, "/make").on["content-security-policy"])["script-src"]).toEqual(["'self'", hash("three()")]);
    expect(rule(file, "/*").on).not.toHaveProperty("content-security-policy");
  });
  it("the page keeps what it needs: USB and passkeys, and nothing it doesn't", () => {
    const policy = rule(file, "/*").on["permissions-policy"];
    for (const on of ["serial=(self)", "publickey-credentials-get=(self)", "publickey-credentials-create=(self)"]) expect(policy).toContain(on);
    for (const off of ["camera=()", "microphone=()", "geolocation=()", "payment=()"]) expect(policy).toContain(off);
  });
  it("only the 3D builder's worker may compile code, and hashed files are kept for a year", () => {
    const hashed = rule(file, "/_next/static/*");
    expect(hashed.off).toContain("Cache-Control");
    expect(csp(hashed.on["content-security-policy"])["script-src"]).toEqual(["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"]);
    expect(hashed.on["cache-control"]).toBe("public, max-age=31536000, immutable");
  });
  it("the release file is never kept", () => {
    expect(rule(file, "/version.json").on["cache-control"]).toBe("no-store");
  });
  it("stops the build when a line is longer than Cloudflare reads", () => {
    expect(Math.max(...file.split("\n").map((l) => l.length))).toBeLessThan(LINE_LIMIT);
    expect(() => headersFile({ "/": Array.from({ length: 60 }, (_, i) => `f(${i})`) })).toThrow(/2,000/);
  });
});

it("reads every page's inline scripts, once each, and no file or data", () => {
  const dir = mkdtempSync(join(tmpdir(), "headers-"));
  mkdirSync(join(dir, "make"));
  writeFileSync(join(dir, "index.html"), `<script src="/a.js"></script><script>one("</p>")</script><script type="application/json">{}</script>`);
  writeFileSync(join(dir, "make", "x.html"), `<script id="_R_">one("</p>")</script><script async="" src="/b.js"></script><script>two()</script>`);
  const pages = { "/": [`one("</p>")`], "/make/x": [`one("</p>")`, "two()"] };
  expect(pageScripts(dir)).toEqual(pages);
  writeHeaders(dir);
  expect(readFileSync(join(dir, "_headers"), "utf8")).toBe(headersFile(pages));
});

it("the build writes them", () => {
  expect(JSON.parse(readFileSync("package.json", "utf8")).scripts.build).toBe("next build && tsx scripts/write-headers.ts out");
});
