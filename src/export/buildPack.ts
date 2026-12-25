import { csvCell } from "@/model/csv";
import { INSTALL_HELP } from "@/flash/help";
import { usesSpeechServer } from "@/catalog/features";
import JSZip from "jszip";
import type { ProjectDoc } from "@/model/project";
import type { BuiltPiece } from "@/geometry/build";
import { READINESS_COPY, type Readiness } from "@/model/readiness";
import { bomCsv } from "@/derive/selectParts";
import { wiringSvg, pinTable } from "@/derive/assignPins";
import { buildGuide } from "@/guide/steps";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { exportProjectJson } from "@/model/store";
import { robotName } from "@/firmware/robotName";
import { colourName } from "@/model/plastics";
import { encodeSettings, settingsFor, SETTINGS_OFFSET } from "@/firmware/settings";
import { sha256Hex } from "@/firmware/manifest";
import { firmwareLicences } from "@/licences/firmware";
import { buildRevisionOf, revisionOf } from "@/model/v1/revision";
import { templateLabel, templateStatus } from "@/templates/status";
import type { Check } from "@/feasibility/types";
import type { OwnedItem } from "@/inventory/types";
import { statusOf, statusText } from "@/check/status";
import { isKit } from "@/geometry/kit/layout";
import { measureFirst, measureLine } from "@/geometry/kit/measure";
import type { PieceName } from "@/model/ids";
import { layText } from "@/print/orient";
import { supportText } from "@/print/settingsText";
import { CONTRIBUTORS } from "./contrib";
import { addContributions } from "./contrib/run";
import type { PackContext } from "./contrib/types";

/** The universal firmware as downloaded from the site: three images at their offsets, plus the sketch source. `version` is the manifest's, when known. */
export type PackFirmware = { images: { name: string; data: Uint8Array; address: number }[]; source: Record<string, string>; version?: string };

const hex = (n: number) => `0x${n.toString(16)}`;

export const FLASH_TXT = (f: PackFirmware, talks = false) => {
  const at = (name: string) => hex(f.images.find((i) => i.name === name)?.address ?? 0);
  return `Installing Poiara's firmware without the browser
================================================

The easiest way is the Install step in Poiara (Chrome or Edge). To do it by hand,
install esptool (pip install "esptool<6"), plug the bare board in (that step of the guide), and run from this folder:

esptool.py --chip esp32s3 write_flash ${at("bootloader")} bootloader.bin ${at("partitions")} partitions.bin ${at("app")} app.bin ${hex(SETTINGS_OFFSET)} poiara-settings.bin

This keeps the bot's saved Wi-Fi and reminders: nothing is written to the nvs area (0x9000-0xffff).
It replaces settings changed on the bot (time zone, nod, blink, name) with the ones from your design.
${talks ? `
This bot uses Poiara's server for speech, and only the Install step in Poiara gives it its voice key. Installed by
hand it shows the time and its reminders and chimes, but it does not speak or listen. If it already had a key, installing by hand
removes it: use the Install step to bring it back.
` : ""}
If it doesn't connect
---------------------
${INSTALL_HELP}
`;
};

/** Adds the firmware files to a zip folder: images, this design's settings, FLASH.txt and the source. */
export function addFirmware(folder: JSZip, p: ProjectDoc, f: PackFirmware, timeZone?: string, designName?: string) {
  for (const i of f.images) folder.file(`${i.name}.bin`, i.data);
  folder.file("poiara-settings.bin", encodeSettings(settingsFor(p, { timeZone, name: robotName(p, designName) })));
  folder.file("FLASH.txt", FLASH_TXT(f, usesSpeechServer(p.features.filter((x) => x.enabled).map((x) => x.id))));
  folder.file("LICENSES.txt", firmwareLicences());
  for (const [name, src] of Object.entries(f.source)) folder.file(`source/${name}`, src);
}

const startHere = (site?: string) => `Your robot's build pack
=======================

Do these in this order:

1. Buy the electronics: parts/shopping-checklist.html. Its first page is a table to show in a store.
2. Measure what the guide's first step names, before you print anything.
3. Print the small fit-test pieces in print/coupons, and try your parts in them:
   "Fit test first" in print/PRINT-SETTINGS.txt says how.
4. Print the rest. Your own printer: print/PRINT-SETTINGS.txt. A print shop: give them the print folder,
   and print/PRINT-SHOP.html, which is the order on one page.
5. Build it: open guide.html in a browser. It has every step, in order, and it can be printed.

Poiara: ${site ?? "the page where you made this design"}
To open this design there again, press "Start from a ready design", then "Open project file", and choose project.poiara.json.
Then press "Build it".
You need that page, in Chrome or Edge on a computer, for the easiest way to install the software.

Nobody at Poiara has built this design. Go by the parts in your hand, and measure before you print.
`;

export const packName = (p: ProjectDoc) => `poiara-${p.shell.styleId}-build-pack.zip`;

const ORIENTATION: Record<string, string> = {
  body: "- body: as exported, flat bottom on the bed.",
  head: "- head: as exported, open bottom on the bed (top face up).",
  neck: "- neck: lay it on one of its flat sides (front or back face down).",
  back: "- back: lay it flat, outside face down.",
  pin: "- pin: stand it on its cap.",
  frame: "- frame: lay it flat, front face down. Print it in black or another dark plastic.",
};
const ORIENTATION_ORDER = ["body", "head", "neck", "back", "pin", "frame"];

/** The same for the current parts, whose pieces lie and are supported in their own way (src/print has the words). */
const kitPrintSettings = (p: ProjectDoc, names: string[]) => `Poiara print settings
=====================

Material: PLA, one colour per piece (${colourName(p.shell.params.color)})
Layer height: 0.2 mm
Walls: 3 perimeters
Infill: 15 %
Supports: ${supportText(p)}

Orientation
${(names as PieceName[]).map((n) => `- ${n}: ${layText(p.shell.styleId, n, true)}.`).join("\n")}

Check before printing: that every piece fits your printer's bed.
${measureFirst(p.parts).map(measureLine).join("\n")}
`;

/** Print settings, with an orientation line only for the pieces this bot really has. */
export const printSettings = (p: ProjectDoc, pieceNames: string[]) => isKit(p.parts) ? kitPrintSettings(p, pieceNames) : `Poiara print settings
=====================

Material: PLA, one colour per piece (${colourName(p.shell.params.color)})
Layer height: 0.2 mm
Walls: 3 perimeters
Infill: 15 %
Supports: off. The body and head roofs are bridges of about ${(p.shell.params.width - 4).toFixed(0)} mm; most printers bridge that with
part cooling on. If yours sags, turn on supports for the roof only.

Orientation
${ORIENTATION_ORDER.filter((n) => pieceNames.includes(n)).map((n) => ORIENTATION[n]).join("\n")}

Check before printing: that every piece fits your printer's bed.
Part sizes are from Poiara's catalogue, not a datasheet — measure your parts with calipers and adjust the shape in Poiara if anything is off.
`;

const csv = (rows: string[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n");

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

/** What the Export tab knows beyond the positional arguments. All optional: older callers pass none. */
export type PackExtra = { designName?: string; checks?: Check[]; inventory?: OwnedItem[]; createdAt?: string; /** The page that opens a design. */ site?: string; /** A picture of each printed piece, as a data URL. */ pictures?: Record<string, string> };

/** MANIFEST.json: what this pack is of, and a SHA-256 for every other file in it. Written last. */
async function manifest(zip: JSZip, ctx: PackContext): Promise<string> {
  const files: { path: string; sha256: string }[] = [];
  for (const path of Object.keys(zip.files).sort()) {
    const entry = zip.files[path];
    if (!entry.dir) files.push({ path, sha256: await sha256Hex(await entry.async("uint8array")) });
  }
  const t = ctx.doc.template;
  return JSON.stringify(
    {
      manifest: 1,
      designName: ctx.designName,
      revision: revisionOf(ctx.doc),
      buildRevision: buildRevisionOf(ctx.doc),
      template: t ? { id: t.id, version: t.version, status: templateStatus(ctx.doc).kind, label: templateLabel(ctx.doc) } : null,
      firmwareVersion: ctx.firmware?.version ?? null,
      createdAt: ctx.createdAt,
      files,
    },
    null,
    2,
  );
}

/**
 * The build pack. Its core files first, then each stream's contributions in stream order (src/export/contrib: a
 * contributor may replace a core file it owns), then PACK-ERRORS.txt if a contributor was left out, then MANIFEST.json.
 */
export async function buildPack(
  p: ProjectDoc,
  pieces: BuiltPiece[],
  firmware: PackFirmware | null,
  stills: Record<string, string>,
  timeZone?: string,
  readiness?: Readiness,
  extra: PackExtra = {},
): Promise<Blob> {
  const zip = new JSZip();
  for (const piece of pieces) zip.file(`print/${piece.name}.stl`, piece.stl);
  zip.file("print/poiara.3mf", await threeMf(pieces));
  zip.file("print/PRINT-SETTINGS.txt", printSettings(p, pieces.map((x) => x.name)));
  zip.file("parts/bom.csv", bomCsv(p.parts, p.region ?? "US"));
  zip.file("wiring/wiring.svg", wiringSvg(p.parts, p.pins));
  zip.file("wiring/pins.csv", csv(pinTable(p.pins, p.parts)));
  if (firmware) addFirmware(zip.folder("firmware")!, p, firmware, timeZone, extra.designName);
  else zip.file("firmware/NOT-AVAILABLE.txt", "The firmware couldn't be downloaded when this pack was made. Open Poiara and download the pack again.\n");
  if (readiness) zip.file("READINESS.txt", `${[READINESS_COPY[readiness], ...(extra.checks?.length ? ["", ...statusText(statusOf(extra.checks, p))] : [])].join("\n")}\n`);
  zip.file("guide.html", offlineGuideHtml(p, buildGuide(p), stills, readiness, !!firmware, extra.site, extra.designName));
  zip.file("START-HERE.txt", startHere(extra.site));
  zip.file("project.poiara.json", exportProjectJson(p));
  const ctx: PackContext = {
    doc: p,
    designName: extra.designName ?? (p.prompt.trim().slice(0, 40).trim() || "Untitled bot"),
    pieces,
    firmware,
    stills,
    timeZone,
    readiness,
    checks: extra.checks ?? [],
    inventory: extra.inventory ?? [],
    pictures: extra.pictures ?? {},
    createdAt: extra.createdAt ?? new Date().toISOString(),
  };
  const errors = await addContributions(zip, ctx, CONTRIBUTORS);
  if (errors.length) zip.file("PACK-ERRORS.txt", `Some extra files could not be made and were left out of this pack:\n\n${errors.map((e) => `- ${e}`).join("\n")}\n`);
  zip.file("MANIFEST.json", await manifest(zip, ctx));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
