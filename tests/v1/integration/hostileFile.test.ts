/** A project file from a stranger can't put code into the pages or the build pack made from it. */
import { describe, expect, it } from "vitest";
import { buildPack } from "@/export/buildPack";
import { importProjectJson, exportProjectJson } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { designWith, olderWith } from "../_kit/docs";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";

const BAD = `red"/><script>alert(1)</script><path d="`;
const bent = (d: ProjectDoc): ProjectDoc => ({ ...d, pins: d.pins.map((p, i) => (i ? p : { ...p, color: BAD })) });

describe("a hostile project file", () => {
  it("is refused when a colour isn't a colour", () => {
    const d = designWith(["clock", "face"], "pod");
    expect(() => importProjectJson(exportProjectJson(d))).not.toThrow();
    expect(() => importProjectJson(JSON.stringify(bent(d)))).toThrow(/not a Poiara project/);
    expect(() => importProjectJson(JSON.stringify({ ...d, shell: { ...d.shell, params: { ...d.shell.params, color: BAD } } }))).toThrow(/not a Poiara project/);
  });
  it.each([["today's parts", designWith(["clock", "face"], "pod")], ["the older parts", olderWith(["clock", "face"], "pod")]])("leaves no code in the pack, with %s", async (_, d) => {
    const pack = await unpack(await buildPack(bent(d), FAKE_PIECES, FAKE_FIRMWARE, {}));
    for (const f of ["guide.html", "wiring/wiring.svg"]) expect(await pack.text(f), f).not.toContain("<script");
  });
  it("leaves no formula in a table", async () => {
    const d = designWith(["clock", "face"], "pod");
    const doc = { ...d, pins: d.pins.map((p, i) => (i ? p : { ...p, partPin: '=HYPERLINK("https://example.test","x")' })) };
    const csv = await (await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}))).text("wiring/pins.csv");
    expect(csv).toContain("HYPERLINK");
    expect(csv).not.toMatch(/(^|,|\n)"?=/);
  });
});
