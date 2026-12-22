/** A 3MF of pieces placed on plates: one object per piece, millimetres. Pure. */
import JSZip from "jszip";
import type { PrinterProfile } from "@/model/v1/printer";
import type { Placed, Plate } from "./plates";

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (v: number) => String(+v.toFixed(4));

/** `positions` starts at the origin (src/print/orient.ts). Triangles that round to a line are left out: 3MF forbids them. */
function object(id: number, name: string, positions: Float32Array): string {
  const index = new Map<string, number>();
  const vertices: string[] = [];
  const triangles: string[] = [];
  const vertex = (i: number) => {
    const key = `x="${num(positions[i])}" y="${num(positions[i + 1])}" z="${num(positions[i + 2])}"`;
    let n = index.get(key);
    if (n === undefined) {
      n = vertices.length;
      index.set(key, n);
      vertices.push(`<vertex ${key}/>`);
    }
    return n;
  };
  for (let t = 0; t + 9 <= positions.length; t += 9) {
    const [a, b, c] = [vertex(t), vertex(t + 3), vertex(t + 6)];
    if (a !== b && b !== c && a !== c) triangles.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
  }
  return `<object id="${id}" name="${xml(name)}" type="model"><mesh><vertices>${vertices.join("")}</vertices><triangles>${triangles.join("")}</triangles></mesh></object>`;
}

/** Row-vector matrix, as 3MF writes it. A quarter turn sends (x, y) to (d − y, x), so the corner stays at x, y. */
const transform = (i: Placed, dx: number) => (i.turned ? `0 1 0 -1 0 0 0 0 1 ${num(i.x + dx + i.d)} ${num(i.y)} 0` : `1 0 0 0 1 0 0 0 1 ${num(i.x + dx)} ${num(i.y)} 0`);

/** `meshes`: each piece's triangles by name. Several plates are set side by side, a fifth of a bed apart. */
export async function threeMf(plates: Plate[], meshes: Record<string, Float32Array>, bed: PrinterProfile["bed"]): Promise<Uint8Array> {
  const objects: string[] = [];
  const items: string[] = [];
  plates.forEach((plate, n) => {
    for (const item of plate.items) {
      const id = objects.length + 1;
      objects.push(object(id, item.name, meshes[item.name] ?? new Float32Array(0)));
      items.push(`<item objectid="${id}" transform="${transform(item, n * bed.x * 1.2)}"/>`);
    }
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
