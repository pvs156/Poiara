import JSZip from "jszip";
import type { ProjectDoc } from "@/model/project";
import type { BuiltPiece } from "@/geometry/build";
import { READINESS_COPY, type Readiness } from "@/model/readiness";
import { bomCsv } from "@/derive/selectParts";
import { wiringSvg, pinTable } from "@/derive/assignPins";
import { buildGuide } from "@/guide/steps";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { exportProjectJson } from "@/model/store";
import { encodeSettings, settingsFor, SETTINGS_OFFSET } from "@/firmware/settings";

/** The universal firmware as downloaded from the site: three images at their offsets, plus the sketch source. */
export type PackFirmware = { images: { name: string; data: Uint8Array; address: number }[]; source: Record<string, string> };

const hex = (n: number) => `0x${n.toString(16)}`;

export const FLASH_TXT = (f: PackFirmware) => {
  const at = (name: string) => hex(f.images.find((i) => i.name === name)?.address ?? 0);
  return `Installing Poiara's firmware without the browser
================================================

The easiest way is the Install step in Poiara (Chrome or Edge). To do it by hand,
install esptool (pip install esptool), plug the bot in, and run from this folder:

esptool.py --chip esp32s3 write_flash ${at("bootloader")} bootloader.bin ${at("partitions")} partitions.bin ${at("app")} app.bin ${hex(SETTINGS_OFFSET)} poiara-settings.bin

This keeps the bot's saved Wi-Fi and reminders: nothing is written to the nvs area (0x9000-0xffff).
It replaces settings changed on the bot (time zone, nod, blink, name) with the ones from your design.
`;
};

/** Adds the firmware files to a zip folder: images, this design's settings, FLASH.txt and the source. */
export function addFirmware(folder: JSZip, p: ProjectDoc, f: PackFirmware, timeZone?: string) {
  for (const i of f.images) folder.file(`${i.name}.bin`, i.data);
  folder.file("poiara-settings.bin", encodeSettings(settingsFor(p, { timeZone })));
  folder.file("FLASH.txt", FLASH_TXT(f));
  for (const [name, src] of Object.entries(f.source)) folder.file(`source/${name}`, src);
}

export const packName = (p: ProjectDoc) => `poiara-${p.shell.styleId}-build-pack.zip`;

const ORIENTATION: Record<string, string> = {
  body: "- body: as exported, flat bottom on the bed.",
  head: "- head: as exported, open bottom on the bed (top face up).",
  neck: "- neck: lay it on one of its flat sides (front or back face down).",
  back: "- back: lay it flat, outside face down.",
  pin: "- pin: stand it on its cap.",
};
const ORIENTATION_ORDER = ["body", "head", "neck", "back", "pin"];

/** Print settings, with an orientation line only for the pieces this bot really has. */
export const printSettings = (p: ProjectDoc, pieceNames: string[]) => `Poiara print settings
=====================

Material: PLA, one colour per piece (${p.shell.params.color})
Layer height: 0.2 mm
Walls: 3 perimeters
Infill: 15 %
Supports: off. The body and head roofs are bridges of about ${(p.shell.params.width - 4).toFixed(0)} mm; most printers bridge that with
part cooling on. If yours sags, turn on supports for the roof only.

Orientation
${ORIENTATION_ORDER.filter((n) => pieceNames.includes(n)).map((n) => ORIENTATION[n]).join("\n")}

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

export async function buildPack(p: ProjectDoc, pieces: BuiltPiece[], firmware: PackFirmware | null, stills: Record<string, string>, timeZone?: string, readiness?: Readiness): Promise<Blob> {
  const zip = new JSZip();
  for (const piece of pieces) zip.file(`print/${piece.name}.stl`, piece.stl);
  zip.file("print/poiara.3mf", await threeMf(pieces));
  zip.file("print/PRINT-SETTINGS.txt", printSettings(p, pieces.map((x) => x.name)));
  zip.file("parts/bom.csv", bomCsv(p.parts, p.region ?? "US"));
  zip.file("wiring/wiring.svg", wiringSvg(p.parts, p.pins));
  zip.file("wiring/pins.csv", csv(pinTable(p.pins)));
  if (firmware) addFirmware(zip.folder("firmware")!, p, firmware, timeZone);
  else zip.file("firmware/NOT-AVAILABLE.txt", "The firmware couldn't be downloaded when this pack was made. Open Poiara and download the pack again.\n");
  if (readiness) zip.file("READINESS.txt", `${READINESS_COPY[readiness]}\n`);
  zip.file("guide.html", offlineGuideHtml(p, buildGuide(p), stills, readiness));
  zip.file("project.poiara.json", exportProjectJson(p));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
