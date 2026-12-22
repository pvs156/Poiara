/** What guide.html says about installing by hand must match the files that are in the same build pack. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildPack } from "@/export/buildPack";
import { designWith } from "../../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../../_kit/pack";

const doc = designWith(["clock"], "rounded-cube");
/** Every path under firmware/ that a text names. */
const named = (text: string) => [...new Set([...text.matchAll(/firmware\/[\w.-]*\w/g)].map((m) => m[0]))];

describe("guide.html and the firmware folder", () => {
  it("every firmware file the guide names is in the pack, and it sends the builder to FLASH.txt for the addresses", async () => {
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}));
    const html = await pack.text("guide.html");
    expect(named(html)).toContain("firmware/FLASH.txt");
    for (const file of named(html)) expect(pack.names, file).toContain(file);
    expect(html).not.toMatch(/at address 0x0/);
  });
  it("a pack made without the firmware names no firmware file", async () => {
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, null, {}));
    const html = await pack.text("guide.html");
    expect(named(html)).toEqual([]);
    expect(html).toContain("Install to my bot");
  });
  it("the README does not name a file that no longer exists", () => {
    expect(readFileSync("README.md", "utf8")).not.toContain("poiara.bin");
  });
});
