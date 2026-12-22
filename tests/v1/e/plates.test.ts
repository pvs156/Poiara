// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { EDGE_MARGIN, PIECE_GAP, fitsPlate, packPlates, type Footprint, type Plate } from "@/print/plates";
import { threeMf } from "@/print/threeMf";
import { boundsOf, boxMesh, meshFaults } from "./mesh";

const bed = { x: 220, y: 220, z: 220 };
const box = (p: Plate["items"][number]) => ({ x0: p.x, y0: p.y, x1: p.x + (p.turned ? p.d : p.w), y1: p.y + (p.turned ? p.w : p.d) });
function expectGood(plates: Plate[], items: Footprint[], b = bed) {
  expect(plates.flatMap((p) => p.items.map((i) => i.name)).sort()).toEqual(items.map((i) => i.name).sort());
  for (const plate of plates) {
    const boxes = plate.items.map(box);
    for (const r of boxes) {
      expect(r.x0).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-6);
      expect(r.y0).toBeGreaterThanOrEqual(EDGE_MARGIN - 1e-6);
      expect(r.x1).toBeLessThanOrEqual(b.x - EDGE_MARGIN + 1e-6);
      expect(r.y1).toBeLessThanOrEqual(b.y - EDGE_MARGIN + 1e-6);
    }
    boxes.forEach((r, i) => boxes.slice(i + 1).forEach((q) => expect(r.x1 + PIECE_GAP <= q.x0 + 1e-6 || q.x1 + PIECE_GAP <= r.x0 + 1e-6 || r.y1 + PIECE_GAP <= q.y0 + 1e-6 || q.y1 + PIECE_GAP <= r.y0 + 1e-6).toBe(true)));
  }
}

describe("whether a piece fits the plate", () => {
  it("keeps 5 mm clear at every edge, allows a quarter turn, and checks the height", () => {
    expect(EDGE_MARGIN).toBe(5);
    expect(fitsPlate([210, 210, 220], bed)).toBe(true);
    expect(fitsPlate([210.5, 100, 50], bed)).toBe(false);
    expect(fitsPlate([100, 100, 220.5], bed)).toBe(false);
    const wide = { x: 250, y: 110, z: 200 };
    expect(fitsPlate([90, 230, 50], wide)).toBe(true); // only when turned
    expect(fitsPlate([110, 230, 50], wide)).toBe(false);
  });
});

describe("packing plates", () => {
  it("puts pieces that fit together on one plate, apart from each other and off the edges", () => {
    const items = [{ name: "a", w: 100, d: 90 }, { name: "b", w: 90, d: 100 }, { name: "c", w: 80, d: 40 }, { name: "d", w: 10, d: 10 }];
    const plates = packPlates(items, bed);
    expect(plates).toHaveLength(1);
    expectGood(plates, items);
  });
  it("starts another plate when one is full", () => {
    const items = [1, 2, 3].map((n) => ({ name: `p${n}`, w: 150, d: 150 }));
    const plates = packPlates(items, bed);
    expect(plates).toHaveLength(3);
    expectGood(plates, items);
  });
  it("turns a piece that only fits sideways", () => {
    const long = { x: 250, y: 110, z: 200 };
    const items = [{ name: "a", w: 60, d: 230 }];
    const plates = packPlates(items, long);
    expect(plates[0].items[0].turned).toBe(true);
    expectGood(plates, items, long);
  });
  it("holds for many mixes of sizes", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 200; n++) {
      const items = Array.from({ length: 1 + Math.floor(rnd() * 7) }, (_, i) => ({ name: `p${i}`, w: 5 + rnd() * 200, d: 5 + rnd() * 200 }));
      expectGood(packPlates(items, bed), items);
    }
  });
  it("gives a piece that is too big a plate of its own, so nothing is dropped", () => {
    const plates = packPlates([{ name: "big", w: 300, d: 40 }, { name: "a", w: 20, d: 20 }], bed);
    expect(plates.flatMap((p) => p.items.map((i) => i.name)).sort()).toEqual(["a", "big"]);
    expect(plates.find((p) => p.items.some((i) => i.name === "big"))!.items).toHaveLength(1);
  });
  it("no pieces, no plates", () => expect(packPlates([], bed)).toEqual([]));
});

describe("the 3MF", () => {
  const mesh = { a: boxMesh([0, 0, 0], [100, 60, 20]), b: boxMesh([0, 0, 0], [30, 150, 10]) } as Record<string, Float32Array>;
  const items = [{ name: "a", w: 100, d: 60 }, { name: "b", w: 30, d: 150 }];
  async function read(bytes: Uint8Array) {
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file("3D/3dmodel.model")!.async("string");
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    return { zip, doc };
  }
  /** Each build item's triangles where they land on the plate. */
  function placed(doc: Document) {
    const objects = new Map([...doc.getElementsByTagName("object")].map((o) => [o.getAttribute("id"), o]));
    return [...doc.getElementsByTagName("item")].map((it) => {
      const o = objects.get(it.getAttribute("objectid"))!;
      const m = it.getAttribute("transform")!.split(" ").map(Number);
      expect(m).toHaveLength(12);
      const v = [...o.getElementsByTagName("vertex")].map((e) => ["x", "y", "z"].map((k) => Number(e.getAttribute(k))));
      const at = (p: number[]) => [0, 1, 2].map((k) => p[0] * m[k] + p[1] * m[3 + k] + p[2] * m[6 + k] + m[9 + k]);
      const tris = [...o.getElementsByTagName("triangle")].flatMap((t) => ["v1", "v2", "v3"].flatMap((k) => at(v[Number(t.getAttribute(k))])));
      return { name: o.getAttribute("name")!, tris };
    });
  }

  it("is well-formed XML in the 3MF layout, in millimetres, with one closed object per piece", async () => {
    const { zip, doc } = await read(await threeMf(packPlates(items, bed), mesh, bed));
    expect(Object.keys(zip.files)).toEqual(expect.arrayContaining(["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"]));
    for (const f of ["[Content_Types].xml", "_rels/.rels"]) expect(new DOMParser().parseFromString(await zip.file(f)!.async("string"), "application/xml").getElementsByTagName("parsererror")).toHaveLength(0);
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(doc.documentElement.getAttribute("unit")).toBe("millimeter");
    expect(doc.getElementsByTagName("object")).toHaveLength(2);
    for (const p of placed(doc)) expect(meshFaults(p.tris), p.name).toEqual({ openEdges: 0, collapsed: 0 });
  });
  it("puts every piece on the bed where the plate says, without overlaps, a turned one still facing outward", async () => {
    const forced: Plate[] = [{ items: [{ name: "a", w: 100, d: 60, x: 10, y: 10, turned: true }, { name: "b", w: 30, d: 150, x: 90, y: 10, turned: false }] }];
    const { doc } = await read(await threeMf(forced, mesh, bed));
    const [a, b] = placed(doc).map((p) => boundsOf(p.tris));
    expect(a).toEqual({ min: [10, 10, 0], max: [70, 110, 20] });
    expect(b).toEqual({ min: [90, 10, 0], max: [120, 160, 10] });
  });
  it("sets several plates side by side, clear of each other", async () => {
    const two: Plate[] = items.map((i) => ({ items: [{ ...i, x: 5, y: 5, turned: false }] }));
    const { doc } = await read(await threeMf(two, mesh, bed));
    const [a, b] = placed(doc).map((p) => boundsOf(p.tris));
    expect(a.max[0]).toBeLessThan(220);
    expect(b.min[0]).toBeGreaterThan(220);
  });
  it("escapes names, and leaves out a triangle that has collapsed to a line", async () => {
    const odd = { 'a<b>&"c"': new Float32Array([...boxMesh([0, 0, 0], [10, 10, 10]), 0, 0, 0, 0, 0, 0, 10, 0, 0]) };
    const { doc } = await read(await threeMf([{ items: [{ name: 'a<b>&"c"', w: 10, d: 10, x: 5, y: 5, turned: false }] }], odd, bed));
    expect(doc.getElementsByTagName("object")[0].getAttribute("name")).toBe('a<b>&"c"');
    expect(doc.getElementsByTagName("triangle")).toHaveLength(12);
  });
});
