import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { oversized, CLOUDFLARE_FILE_LIMIT } from "../../scripts/check-asset-sizes";

describe("asset size check", () => {
  it("finds files over the limit, in nested folders too", () => {
    const dir = mkdtempSync(join(tmpdir(), "sizes-"));
    mkdirSync(join(dir, "a"));
    writeFileSync(join(dir, "small.bin"), new Uint8Array(10));
    writeFileSync(join(dir, "a", "big.bin"), new Uint8Array(30));
    expect(oversized(dir, 20)).toEqual([{ file: join("a", "big.bin"), bytes: 30 }]);
  });

  it("keeps a margin under Cloudflare's 25 MiB per-file limit", () => {
    expect(CLOUDFLARE_FILE_LIMIT).toBe(24 * 1024 * 1024);
  });

  it("passes the CAD engine, the biggest file we ship", () => {
    expect(oversized("public", CLOUDFLARE_FILE_LIMIT)).toEqual([]);
  });
});
