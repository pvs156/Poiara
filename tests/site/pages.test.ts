import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import type { Metadata } from "next";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/landing/Landing", () => ({ Landing: () => null }));
vi.mock("@/landing/MakeGate", () => ({ MakeGate: () => null }));

import { metadata as home } from "@/app/page";
import { metadata as make } from "@/app/make/page";
import { metadata as licences } from "@/app/licences/page";
import { metadata as missing } from "@/app/not-found";
import sitemap from "@/app/sitemap";
import { SITE_URL } from "@/site";

const PAGES: Metadata[] = [home, make, licences, missing];
const tracked = () => execFileSync("git", ["ls-files", "src", "worker/src"], { encoding: "utf8" }).trim().split("\n").filter((f) => /\.tsx?$/.test(f) && existsSync(f));

describe("every page says what it is", () => {
  it("has its own title and its own description", () => {
    for (const key of ["title", "description"] as const) {
      const all = PAGES.map((m) => JSON.stringify(m[key]));
      expect(all.every((x) => x && x.length > 8), key).toBe(true);
      expect(new Set(all).size, key).toBe(PAGES.length);
    }
  });
  it("has no long dashes in them", () => {
    expect(JSON.stringify(PAGES)).not.toContain("—");
  });
});

describe("the site's address", () => {
  it("is written once", () => {
    const host = new URL(SITE_URL).host;
    expect(tracked().filter((f) => readFileSync(f, "utf8").includes(host)).filter((f) => f !== "src/site.ts")).toEqual([]);
  });
  it("starts every address in the sitemap, which has every page and no missing one", () => {
    const urls = sitemap().map((x) => x.url);
    expect(urls).toEqual(expect.arrayContaining([SITE_URL, `${SITE_URL}/make`, `${SITE_URL}/licences`]));
    for (const u of urls) {
      expect(u.startsWith(SITE_URL)).toBe(true);
      expect(existsSync(`src/app${new URL(u).pathname.replace(/\/$/, "")}/page.tsx`), u).toBe(true);
    }
  });
});

describe("icons and the shared picture", () => {
  const png = (f: string) => {
    const b = readFileSync(f);
    expect(b.subarray(1, 4).toString()).toBe("PNG");
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  it("the shared picture is 1200x630 and says what it shows", () => {
    expect(png("src/app/opengraph-image.png")).toEqual([1200, 630]);
    expect(readFileSync("src/app/opengraph-image.png").length).toBeLessThan(600_000);
    expect(readFileSync("src/app/opengraph-image.alt.txt", "utf8").trim()).not.toBe("");
  });
  it("a phone's home screen gets a 180x180 icon", () => {
    expect(png("src/app/apple-icon.png")).toEqual([180, 180]);
  });
  it("the tab icon is drawn from the logo's own O", async () => {
    const { MARK } = await import("@/landing/mark");
    const svg = readFileSync("src/app/icon.svg", "utf8");
    for (const [d] of MARK.slice(1, 3)) expect(svg).toContain(d);
    expect(existsSync("src/app/favicon.ico")).toBe(true);
  });
});
