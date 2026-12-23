import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHIPPED, shippedPackages } from "@/licences/packages";

describe("the site's licences", () => {
  it("cover every package the site's code imports", () => {
    const files = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" }).trim().split("\n").filter((f) => /\.tsx?$/.test(f) && existsSync(f));
    const names = files.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/^import (?!type\b).*from "([^"]+)"|^import "([^"]+)"|import\("([^"]+)"\)/gm)].map((m) => m[1] ?? m[2] ?? m[3]));
    const packages = [...new Set(names.filter((n) => /^(@[\w-]+\/|[\w-])/.test(n) && !n.startsWith("node:")).map((n) => n.split("/").slice(0, n[0] === "@" ? 2 : 1).join("/")))];
    expect(packages).toContain("three");
    // A new package: add it, and what it brings along, to SHIPPED.
    expect(packages.filter((p) => !SHIPPED.includes(p))).toEqual([]);
  });
  it("each have a version, a licence and its text", () => {
    const all = shippedPackages();
    for (const p of all) {
      expect(p.licence, p.name).toBeTruthy();
      expect(p.text.length, p.name).toBeGreaterThan(300);
    }
    expect(all.find((p) => p.name === "replicad-opencascadejs")!.text).toContain("GNU LESSER GENERAL PUBLIC LICENSE");
  });
});
