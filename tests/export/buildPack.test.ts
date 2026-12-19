import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { buildPack, threeMf, packName } from "@/export/buildPack";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { generateFirmware } from "@/firmware/generate";
import type { BuiltPiece } from "@/geometry/build";
import type { FeatureId, PieceName } from "@/model/ids";

const ALL: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];
function project(status: ProjectDoc["firmware"]["status"]): ProjectDoc {
  const p = newProject("desk bot");
  p.features = ALL.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(ALL);
  p.pins = assignPins(p.parts);
  p.firmware = { status, files: generateFirmware(p) };
  return p;
}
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
  it("contains every planned file when firmware compiled", async () => {
    const { names, zip } = await paths(await buildPack(project("ok"), pieces, new Uint8Array([1, 2, 3]), {}));
    for (const n of [
      "print/body.stl", "print/head.stl", "print/neck.stl", "print/back.stl", "print/pin.stl", "print/poiara.3mf", "print/PRINT-SETTINGS.txt",
      "parts/bom.csv", "wiring/wiring.svg", "wiring/pins.csv", "firmware/poiara/poiara.ino", "firmware/poiara/config.h",
      "firmware/poiara.bin", "guide.html", "project.poiara.json",
    ])
      expect(names).toContain(n);
    expect(await zip.file("print/PRINT-SETTINGS.txt")!.async("string")).toMatch(/head: as exported, open bottom on the bed/);
  });
  it("marks uncompiled firmware and leaves out the .bin", async () => {
    const { names } = await paths(await buildPack(project("not-compiled"), pieces, undefined, {}));
    expect(names).toContain("firmware/NOT-COMPILED.txt");
    expect(names).not.toContain("firmware/poiara.bin");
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
