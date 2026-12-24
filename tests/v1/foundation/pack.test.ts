/**
 * The build pack's own machinery. Every stream's contributor file is replaced by an empty one, so "no contributions"
 * is set up here and does not depend on what the streams' files hold.
 */
import { describe, it, expect, vi } from "vitest";
import JSZip from "jszip";

vi.mock("@/export/contrib/a", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/b", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/c", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/d1", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/d2", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/e", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/f", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/g", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/h", () => ({ pack: { files: () => [] } }));
vi.mock("@/export/contrib/i", () => ({ pack: { files: () => [] } }));

import { buildPack, printSettings } from "@/export/buildPack";
import { CONTRIBUTORS } from "@/export/contrib";
import { addContributions, mayWrite, PackPathError } from "@/export/contrib/run";
import type { PackContext, PackContributor } from "@/export/contrib/types";
import { bomCsv } from "@/derive/selectParts";
import { sha256Hex } from "@/firmware/manifest";
import { buildRevisionOf, revisionOf } from "@/model/v1/revision";
import { STREAM_IDS, type StreamId } from "@/model/v1/streams";
import { designWith } from "../_kit/docs";
import { GOOD } from "../_kit/fields";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";

const doc = designWith(["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"], "rounded-cube", "a desk bot that nods");
const CORE = [
  "print/body.stl", "print/head.stl", "print/neck.stl", "print/back.stl", "print/pin.stl", "print/poiara.3mf", "print/PRINT-SETTINGS.txt",
  "parts/bom.csv", "wiring/wiring.svg", "wiring/pins.csv",
  "firmware/bootloader.bin", "firmware/partitions.bin", "firmware/app.bin", "firmware/poiara-settings.bin", "firmware/FLASH.txt", "firmware/LICENSES.txt",
  "firmware/source/poiara.ino", "firmware/source/partitions.csv",
  "READINESS.txt", "guide.html", "project.poiara.json",
];
const ctx = (over: Partial<PackContext> = {}): PackContext => ({ doc, designName: "Desk bot", pieces: FAKE_PIECES, firmware: FAKE_FIRMWARE, stills: {}, checks: [], inventory: [], createdAt: "2026-12-21T10:00:00.000Z", ...over });
const by = (list: Partial<Record<StreamId, PackContributor>>) => STREAM_IDS.map((stream) => ({ stream, pack: list[stream] ?? { files: () => [] } }));

describe("the build pack with no contributions", () => {
  it("every stream has a contributor, in the fixed order", async () => {
    expect(CONTRIBUTORS.map((c) => c.stream)).toEqual(["a", "b", "c", "d1", "d2", "e", "f", "g", "h", "i"]);
    for (const c of CONTRIBUTORS) expect(Array.isArray(await c.pack.files(ctx())), c.stream).toBe(true);
  });
  it("holds exactly the files it always did, plus START-HERE.txt and MANIFEST.json, and no PACK-ERRORS.txt", async () => {
    const { names } = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, "Europe/London", "experimental"));
    expect([...names].sort()).toEqual([...CORE, "START-HERE.txt", "MANIFEST.json"].sort());
  });
  it("its old six-argument call still works, and the core files say what they always said", async () => {
    const { text } = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}));
    expect(await text("parts/bom.csv")).toBe(bomCsv(doc.parts, "US"));
    expect(await text("print/PRINT-SETTINGS.txt")).toBe(printSettings(doc, FAKE_PIECES.map((p) => p.name)));
    expect(JSON.parse(await text("project.poiara.json"))).toEqual(JSON.parse(JSON.stringify(doc)));
  });
});

describe("MANIFEST.json", () => {
  it("names the design, both revisions, the firmware version and the creation time", async () => {
    const { text } = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, "Europe/London", "experimental", { designName: "Clocky", createdAt: "2026-12-21T10:00:00.000Z" }));
    const m = JSON.parse(await text("MANIFEST.json"));
    expect(m.designName).toBe("Clocky");
    expect(m.revision).toBe(revisionOf(doc));
    expect(m.buildRevision).toBe(buildRevisionOf(doc));
    expect(m.firmwareVersion).toBe("abc1234");
    expect(m.createdAt).toBe("2026-12-21T10:00:00.000Z");
    expect(m.template).toBeNull();
  });
  it("carries a SHA-256 for every other file in the pack, and each one matches", async () => {
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}, undefined, "experimental"));
    const m = JSON.parse(await pack.text("MANIFEST.json")) as { files: { path: string; sha256: string }[] };
    expect(m.files.map((f) => f.path)).toEqual(pack.names.filter((n) => n !== "MANIFEST.json").sort());
    for (const f of m.files) expect(f.sha256, f.path).toBe(await sha256Hex(await pack.bytes(f.path)));
  });
  it("without a name it uses the prompt; without firmware the version is null; a template reference is named", async () => {
    const pack = await unpack(await buildPack({ ...doc, template: GOOD.template }, FAKE_PIECES, null, {}));
    const m = JSON.parse(await pack.text("MANIFEST.json"));
    expect(m.designName).toBe("a desk bot that nods");
    expect(m.firmwareVersion).toBeNull();
    // id and version are the design's own; status and label are whatever the template contract (stream A) says of it
    expect(Object.keys(m.template)).toEqual(["id", "version", "status", "label"]);
    expect(m.template).toMatchObject({ id: "desk-clock", version: 1 });
    expect(["none", "matches", "modified", "older"]).toContain(m.template.status);
    expect(m.template.label === null || typeof m.template.label === "string").toBe(true);
    expect(typeof m.createdAt).toBe("string");
    expect(Number.isNaN(Date.parse(m.createdAt))).toBe(false);
  });
  it("is the last file written, and is not listed in itself", async () => {
    const pack = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}));
    expect(pack.names[pack.names.length - 1]).toBe("MANIFEST.json");
    expect(JSON.parse(await pack.text("MANIFEST.json")).files.some((f: { path: string }) => f.path === "MANIFEST.json")).toBe(false);
  });
});

describe("pack contributors", () => {
  it("each stream may write only its own paths", () => {
    const yes: [StreamId, string][] = [
      ["d1", "parts/bom.csv"], ["d1", "parts/COSTS.txt"], ["d2", "parts/shopping-checklist.html"],
      ["e", "print/body.stl"], ["e", "print/poiara.3mf"], ["e", "print/plate-2.3mf"], ["e", "print/coupons/screen.stl"], ["e", "print/PRINT-SETTINGS.txt"],
      ["f", "FEASIBILITY.txt"], ["g", "behavior/rules.txt"], ["g", "sim/script.json"], ["g", "sim/expected-log.txt"],
    ];
    for (const [s, p] of yes) expect(mayWrite(s, p), `${s} ${p}`).toBe(true);
    const no: [StreamId, string][] = [
      ["a", "LIBRARY.txt"], ["b", "history.json"], ["c", "intake.txt"], ["h", "guide.html"], ["i", "firmware/app.bin"],
      ["d1", "parts/shopping-checklist.html"], ["d2", "parts/bom.csv"], ["d1", "print/body.stl"], ["e", "parts/bom.csv"], ["e", "printing.txt"], ["e", "print/"],
      ["f", "feasibility.txt"], ["f", "parts/FEASIBILITY.txt"], ["g", "behavior"], ["g", "firmware/poiara-settings.bin"],
      ["e", "print/../project.poiara.json"], ["g", "sim/../../evil"], ["e", "/print/x"], ["f", "MANIFEST.json"], ["d1", "PACK-ERRORS.txt"],
    ];
    for (const [s, p] of no) expect(mayWrite(s, p), `${s} ${p}`).toBe(false);
  });
  it("files are written in stream order after the core files; a later stream or a replacement wins", async () => {
    const zip = new JSZip();
    zip.file("parts/bom.csv", "core");
    zip.file("print/body.stl", "core stl");
    const order: string[] = [];
    const errors = await addContributions(
      zip,
      ctx(),
      by({
        g: { files: () => (order.push("g"), [{ path: "behavior/rules.txt", data: "rules" }]) },
        d1: { files: async () => (order.push("d1"), [{ path: "parts/bom.csv", data: "from d1" }, { path: "parts/COSTS.txt", data: "costs" }]) },
        e: { files: () => (order.push("e"), [{ path: "print/body.stl", data: new Uint8Array([7, 7]) }]) },
      }),
    );
    expect(errors).toEqual([]);
    expect(order).toEqual(["d1", "e", "g"]);
    expect(await zip.file("parts/bom.csv")!.async("string")).toBe("from d1");
    expect(await zip.file("parts/COSTS.txt")!.async("string")).toBe("costs");
    expect([...(await zip.file("print/body.stl")!.async("uint8array"))]).toEqual([7, 7]);
    expect(await zip.file("behavior/rules.txt")!.async("string")).toBe("rules");
  });
  it("gives each contributor the pack's context", async () => {
    const seen: PackContext[] = [];
    const c = ctx({ timeZone: "Europe/London", readiness: "experimental" });
    await addContributions(new JSZip(), c, by({ f: { files: (x) => (seen.push(x), []) } }));
    expect(seen[0]).toBe(c);
  });
  it("a path outside the stream's own throws in tests, and nothing of that contributor is written", async () => {
    const zip = new JSZip();
    const bad = by({ d2: { files: () => [{ path: "parts/shopping-checklist.html", data: "ok" }, { path: "parts/bom.csv", data: "not yours" }] } });
    await expect(addContributions(zip, ctx(), bad)).rejects.toThrow(PackPathError);
    await expect(addContributions(zip, ctx(), bad)).rejects.toThrow(/d2.*parts\/bom\.csv/);
    expect(zip.file("parts/shopping-checklist.html")).toBeNull();
  });
  it("outside tests the same mistake is skipped and named, and the pack is still made", async () => {
    const zip = new JSZip();
    const errors = await addContributions(zip, ctx(), by({ d2: { files: () => [{ path: "parts/bom.csv", data: "not yours" }] }, f: { files: () => [{ path: "FEASIBILITY.txt", data: "report" }] } }), { strict: false });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/d2/);
    expect(zip.file("parts/bom.csv")).toBeNull();
    expect(await zip.file("FEASIBILITY.txt")!.async("string")).toBe("report");
  });
  it("a contributor that throws, or rejects, is skipped and named; the others still write", async () => {
    const zip = new JSZip();
    const errors = await addContributions(
      zip,
      ctx(),
      by({
        d1: { files: () => { throw new Error("cost bug"); } },
        e: { files: async () => { throw new Error("print bug"); } },
        f: { files: () => [{ path: "FEASIBILITY.txt", data: "report" }] },
      }),
    );
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/d1.*cost bug/);
    expect(errors[1]).toMatch(/e.*print bug/);
    expect(await zip.file("FEASIBILITY.txt")!.async("string")).toBe("report");
  });
});
