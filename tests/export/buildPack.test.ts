import { describe, it, expect, vi } from "vitest";
import JSZip from "jszip";

// The core pack: what buildPack writes itself. The V1 streams add and replace files through src/export/contrib, and
// each tests its own; here every contributor adds nothing.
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

import { buildPack, threeMf, packName, printSettings } from "@/export/buildPack";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { decodeSettings, settingsFor } from "@/firmware/settings";
import type { BuiltPiece } from "@/geometry/build";
import type { FeatureId, PieceName } from "@/model/ids";
import { READINESS_COPY } from "@/model/readiness";

const ALL: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];
function project(status: ProjectDoc["firmware"]["status"]): ProjectDoc {
  const p = newProject("desk bot");
  p.features = ALL.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(ALL);
  p.pins = assignPins(p.parts);
  p.firmware = { status, files: {} };
  return p;
}
const FIRMWARE = {
  images: [
    { name: "bootloader", data: new Uint8Array([1]), address: 0x0 },
    { name: "partitions", data: new Uint8Array([2]), address: 0x8000 },
    { name: "app", data: new Uint8Array([3]), address: 0x10000 },
  ],
  source: { "poiara.ino": "void setup() {}", "partitions.csv": "nvs, data, nvs, 0x9000, 0x5000" },
};
const tri = (name: PieceName): BuiltPiece => ({
  name,
  volume: 1,
  stl: new Uint8Array(84 + 50),
  mesh: { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normals: new Float32Array(9) },
});
const pieces = (["body", "head", "neck", "back", "pin"] as PieceName[]).map(tri);

async function paths(blob: Blob) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  return { zip, names: Object.keys(zip.files).filter((n) => !zip.files[n].dir) };
}

describe("buildPack", () => {
  it("contains every planned file, with the universal firmware and this design's settings", async () => {
    const p = project("ok");
    const { names, zip } = await paths(await buildPack(p, pieces, FIRMWARE, {}));
    for (const n of [
      "print/body.stl", "print/head.stl", "print/neck.stl", "print/back.stl", "print/pin.stl", "print/poiara.3mf", "print/PRINT-SETTINGS.txt",
      "parts/bom.csv", "wiring/wiring.svg", "wiring/pins.csv",
      "firmware/bootloader.bin", "firmware/partitions.bin", "firmware/app.bin", "firmware/poiara-settings.bin", "firmware/FLASH.txt",
      "firmware/source/poiara.ino", "firmware/source/partitions.csv",
      "guide.html", "project.poiara.json",
    ])
      expect(names).toContain(n);
    expect(await zip.file("print/PRINT-SETTINGS.txt")!.async("string")).toMatch(/head: as exported, open bottom on the bed/);
    const settings = new Uint8Array(await zip.file("firmware/poiara-settings.bin")!.async("uint8array"));
    expect(decodeSettings(settings)?.features).toEqual(settingsFor(p).features);
  });
  it("writes the exact esptool command, which keeps Wi-Fi and reminders", async () => {
    const { zip } = await paths(await buildPack(project("ok"), pieces, FIRMWARE, {}));
    const txt = await zip.file("firmware/FLASH.txt")!.async("string");
    expect(txt).toContain("esptool.py --chip esp32s3 write_flash 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 app.bin 0x310000 poiara-settings.bin");
    expect(txt).toMatch(/keeps .*Wi-Fi.*reminders/i);
  });
  it("says so when the firmware couldn't be downloaded", async () => {
    const { names, zip } = await paths(await buildPack(project("not-compiled"), pieces, null, {}));
    expect(names).toContain("firmware/NOT-AVAILABLE.txt");
    expect(names).not.toContain("firmware/app.bin");
    expect(await zip.file("firmware/NOT-AVAILABLE.txt")!.async("string")).toContain("The firmware couldn't be downloaded when this pack was made. Open Poiara and download the pack again.");
  });
  it("links the parts list to the project's country", async () => {
    const p = { ...project("ok"), region: "GB" as const };
    const { zip } = await paths(await buildPack(p, pieces, FIRMWARE, {}));
    expect(await zip.file("parts/bom.csv")!.async("string")).toContain("amazon.co.uk");
  });
  it("names the pack after the style", () => {
    expect(packName(project("ok"))).toBe("poiara-rounded-cube-build-pack.zip");
  });
});

describe("threeMf", () => {
  it("is a zip with a 3D model holding one object per piece", async () => {
    const zip = await JSZip.loadAsync(await threeMf(pieces));
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"]));
    const model = await zip.file("3D/3dmodel.model")!.async("string");
    expect((model.match(/<object /g) ?? []).length).toBe(5);
    expect(model).toContain('unit="millimeter"');
  });
});

describe("print pieces match the bot", () => {
  const podPieces = pieces.filter((x) => x.name === "body" || x.name === "back");
  it("a Pod pack holds only the Pod's STLs, 3MF objects and settings lines", async () => {
    const p = project("ok");
    p.shell.styleId = "pod";
    const { names, zip } = await paths(await buildPack(p, podPieces, FIRMWARE, {}));
    expect(names.filter((n) => n.startsWith("print/") && n.endsWith(".stl")).sort()).toEqual(["print/back.stl", "print/body.stl"]);
    const mf = await JSZip.loadAsync(await zip.file("print/poiara.3mf")!.async("uint8array"));
    expect(((await mf.file("3D/3dmodel.model")!.async("string")).match(/<object /g) ?? []).length).toBe(2);
    const txt = await zip.file("print/PRINT-SETTINGS.txt")!.async("string");
    expect(txt).toMatch(/- body:/);
    expect(txt).toMatch(/- back:/);
    expect(txt).not.toMatch(/- head:|- neck:|- pin:/);
  });
  it("a Classic pack lists body, head, neck, back and pin", async () => {
    const { zip } = await paths(await buildPack(project("ok"), pieces, FIRMWARE, {}));
    const txt = await zip.file("print/PRINT-SETTINGS.txt")!.async("string");
    for (const n of ["body", "head", "neck", "back", "pin"]) expect(txt).toContain(`- ${n}:`);
  });
  it("printSettings differs only in the orientation lines", () => {
    const p = project("ok");
    const strip = (t: string) => t.split("\n").filter((l) => !/^- (body|head|neck|back|pin):/.test(l)).join("\n");
    const a = printSettings(p, ["body", "back"]);
    const b = printSettings(p, ["body", "head", "neck", "back", "pin"]);
    expect(a).not.toBe(b);
    expect(strip(a)).toBe(strip(b));
  });

  it("writes READINESS.txt and shows the same copy at the top of guide.html", async () => {
    const { zip } = await paths(await buildPack(project("ok"), pieces, FIRMWARE, {}, undefined, "experimental"));
    expect(await zip.file("READINESS.txt")!.async("string")).toContain(READINESS_COPY.experimental);
    const html = await zip.file("guide.html")!.async("string");
    expect(html).toContain("Experimental — this combination hasn&#39;t been built".replace("&#39;", "'"));
    expect(html.indexOf("Experimental")).toBeLessThan(html.indexOf("<section>"));
  });
});
