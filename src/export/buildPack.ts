import JSZip from "jszip";
import type { ProjectDoc } from "@/model/project";
import type { BuiltPiece } from "@/geometry/build";
import { bomCsv } from "@/derive/selectParts";
import { wiringSvg, pinTable } from "@/derive/assignPins";
import { buildGuide } from "@/guide/steps";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { exportProjectJson } from "@/model/store";

export const packName = (p: ProjectDoc) => `poiara-${p.shell.styleId}-build-pack.zip`;

const PRINT_SETTINGS = (p: ProjectDoc) => `Poiara print settings
=====================

Material: PLA, one colour per piece (${p.shell.params.color})
Layer height: 0.2 mm
Walls: 3 perimeters
Infill: 15 %
Supports: off. The body and head roofs are bridges of about ${(p.shell.params.width - 4).toFixed(0)} mm; most printers bridge that with
part cooling on. If yours sags, turn on supports for the roof only.

Orientation
- body: as exported, flat bottom on the bed.
- head: as exported, open bottom on the bed (top face up).
- neck: lay it on one of its flat sides (front or back face down).
- back: lay it flat, outside face down.
- pin: stand it on its cap.

Check before printing: every piece fits a 220 × 220 × 220 mm bed.
Part sizes come from datasheets — measure your parts with calipers and adjust the shape in Poiara if anything is off.
`;

const csv = (rows: string[][]) => rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n");

/** A minimal 3MF (one object per piece, millimetres) for slicers that prefer it to STL. */
export async function threeMf(pieces: BuiltPiece[]): Promise<Uint8Array> {
  const objects: string[] = [];
  const items: string[] = [];
  pieces.forEach((piece, i) => {
    const id = i + 1;
    const pos = piece.mesh.positions;
    const index = new Map<string, number>();
    const verts: string[] = [];
    const tris: string[] = [];
    const v = (k: number) => {
      const key = `${pos[k].toFixed(4)},${pos[k + 1].toFixed(4)},${pos[k + 2].toFixed(4)}`;
      let n = index.get(key);
      if (n === undefined) {
        n = verts.length;
        index.set(key, n);
        verts.push(`<vertex x="${pos[k].toFixed(4)}" y="${pos[k + 1].toFixed(4)}" z="${pos[k + 2].toFixed(4)}"/>`);
      }
      return n;
    };
    for (let t = 0; t < pos.length; t += 9) tris.push(`<triangle v1="${v(t)}" v2="${v(t + 3)}" v3="${v(t + 6)}"/>`);
    objects.push(`<object id="${id}" name="${piece.name}" type="model"><mesh><vertices>${verts.join("")}</vertices><triangles>${tris.join("")}</triangles></mesh></object>`);
    items.push(`<item objectid="${id}"/>`);
  });
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
  );
  zip.file(
    "3D/3dmodel.model",
    `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects.join("")}</resources><build>${items.join("")}</build></model>`,
  );
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function buildPack(p: ProjectDoc, pieces: BuiltPiece[], bin: Uint8Array | undefined, stills: Record<string, string>): Promise<Blob> {
  const zip = new JSZip();
  for (const piece of pieces) zip.file(`print/${piece.name}.stl`, piece.stl);
  zip.file("print/poiara.3mf", await threeMf(pieces));
  zip.file("print/PRINT-SETTINGS.txt", PRINT_SETTINGS(p));
  zip.file("parts/bom.csv", bomCsv(p.parts));
  zip.file("wiring/wiring.svg", wiringSvg(p.parts, p.pins));
  zip.file("wiring/pins.csv", csv(pinTable(p.pins)));
  for (const [name, src] of Object.entries(p.firmware.files)) zip.file(`firmware/${name}`, src);
  if (p.firmware.status === "ok" && bin) zip.file("firmware/poiara.bin", bin);
  else
    zip.file(
      "firmware/NOT-COMPILED.txt",
      `This firmware has not been compiled yet, so there is no poiara.bin.\n\nOpen Poiara, go to Code, press Compile, then download the pack again.\n${p.firmware.log ? `\nLast message:\n${p.firmware.log}\n` : ""}`,
    );
  zip.file("guide.html", offlineGuideHtml(p, buildGuide(p), stills));
  zip.file("project.poiara.json", exportProjectJson(p));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
