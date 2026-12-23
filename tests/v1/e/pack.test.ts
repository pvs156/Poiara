/** What the build pack's print/ folder holds, made from the real CAD of every body. */
import { afterEach, beforeAll, describe, it, expect, vi } from "vitest";
import JSZip from "jszip";
import { buildPieces, type BuiltPiece } from "@/geometry/build";
import { pack } from "@/export/contrib/e";
import { mayWrite } from "@/export/contrib/run";
import type { PackContext } from "@/export/contrib/types";
import { buildPack } from "@/export/buildPack";
import { customPrinter } from "@/catalog/printers";
import { printPrep } from "@/print/prep";
import { GENERIC_FDM } from "@/print/profile";
import { supportText } from "@/print/settingsText";
import { readStl } from "@/print/stl";
import { runChecks } from "@/feasibility/registry";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS, type PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { FAKE_FIRMWARE, FAKE_PIECES, unpack } from "../_kit/pack";
import { areaOnBed, bot, boundsOf, boxMesh, enclosed, loadCad, meshFaults, shelves } from "./mesh";

const ctx = (doc: ProjectDoc, pieces: BuiltPiece[]): PackContext => ({ doc, designName: "Bot", pieces, firmware: null, stills: {}, checks: [], inventory: [], createdAt: "2026-12-21T10:00:00.000Z" });
const files = async (doc: ProjectDoc, pieces: BuiltPiece[]) => new Map((await pack.files(ctx(doc, pieces))).map((f) => [f.path, f.data]));
const prepOf = (doc: ProjectDoc, pieces: BuiltPiece[]) => printPrep(doc, pieces.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume })));

afterEach(() => vi.unstubAllGlobals());

describe.each(STYLE_IDS)("the print files of a %s", (styleId) => {
  const doc = bot(styleId);
  let pieces: BuiltPiece[];
  let out: Map<string, string | Uint8Array>;
  beforeAll(async () => {
    await loadCad();
    ({ pieces } = await buildPieces(doc));
    out = await files(doc, pieces);
  }, 400_000);
  const stl = (name: PieceName) => readStl(out.get(`print/${name}.stl`) as Uint8Array);

  it("every STL is closed, rests on z = 0, fits the generic bed and has its source's triangles", () => {
    expect(pieces.map((p) => p.name)).toEqual(styleId === "pod" ? ["body", "back", "frame"] : ["body", "head", "neck", "back", "pin", "frame"]);
    for (const piece of pieces) {
      const p = stl(piece.name);
      expect(p.length / 9, piece.name).toBe(new DataView(piece.stl.buffer, piece.stl.byteOffset).getUint32(80, true));
      expect(meshFaults(p), piece.name).toEqual({ openEdges: 0, collapsed: 0 });
      const { min, max } = boundsOf(p);
      expect(min, piece.name).toEqual([0, 0, 0]);
      expect(Math.max(max[0], max[1]), piece.name).toBeLessThanOrEqual(210);
      expect(max[2], piece.name).toBeLessThanOrEqual(220);
      // It lies on a real face, not on an edge or a curve.
      expect(areaOnBed(p), `${piece.name} on the bed`).toBeGreaterThan(piece.name === "pin" ? 25 : 250);
    }
    expect(prepOf(doc, pieces).tooBig).toEqual([]);
  }, 240_000);

  it("the right face is down", () => {
    const { width: w, depth: d, height: h } = doc.shell.params;
    /** Where the lowest points of the print sit in the finished bot, along one axis. */
    const downAt = (name: PieceName, axis: number) => {
      const source = readStl(pieces.find((x) => x.name === name)!.stl), p = stl(name);
      const at = new Set<number>();
      for (let i = 0; i < p.length; i += 3) if (p[i + 2] === 0) at.add(+source[i + axis].toFixed(2));
      return [...at];
    };
    expect(downAt("back", 1)).toEqual([+(d / 2).toFixed(2)]); // its outside face
    if (styleId === "pod") return expect(downAt("body", 1)).toEqual([+(-d / 2).toFixed(2)]); // its front
    expect(downAt("body", 2)).toEqual([0]);
    expect(downAt("head", 2)).toEqual([+STYLES[styleId].headBottomZ(doc.shell.params).toFixed(2)]);
    expect(downAt("neck", 1)).toEqual([-10]);
    expect(downAt("pin", 0)).toEqual([21.5]); // its cap
    expect([w, h].every((v) => v > 0)).toBe(true);
  });

  it("poiara.3mf holds one closed object a piece, and each plate has a file of its own when there are several", async () => {
    const plates = prepOf(doc, pieces).plates;
    const model = async (path: string) => (await JSZip.loadAsync(out.get(path) as Uint8Array)).file("3D/3dmodel.model")!.async("string");
    const names = (xml: string) => [...xml.matchAll(/<object id="\d+" name="(\w+)"/g)].map((m) => m[1]).sort();
    expect(names(await model("print/poiara.3mf"))).toEqual(pieces.map((p) => p.name).sort());
    const plateFiles = [...out.keys()].filter((k) => /plate-\d+\.3mf$/.test(k));
    expect(plateFiles).toEqual(plates.length > 1 ? plates.map((_, i) => `print/plate-${i + 1}.3mf`) : []);
    for (const [i, path] of plateFiles.entries()) expect(names(await model(path))).toEqual(plates[i].items.map((x) => x.name).sort());
  });

  it("grams are the volume the printed file encloses times the density, within 1 %", () => {
    for (const r of prepOf(doc, pieces).pieces) expect(Math.abs(r.estimate.grams / ((enclosed(stl(r.name)) / 1000) * 1.24) - 1), r.name).toBeLessThan(0.01);
  }, 120_000);

  it("the support advice covers the biggest shelves that start in mid-air", () => {
    const posts = shelves(stl("body")).filter((s) => s.area > 400);
    const advice = supportText(doc);
    if (styleId !== "pod") {
      // Only the roofs, which bridge from wall to wall.
      const { height } = doc.shell.params;
      expect(posts.every((s) => s.z > height - 5)).toBe(true);
      return expect(advice).toMatch(/roofs are bridges/);
    }
    // The board's two end posts, high above the front wall that lies on the bed, and the recess for the screen frame, 2 mm up.
    const high = posts.filter((s) => s.z > 30), low = posts.filter((s) => s.z <= 30);
    expect(high).toHaveLength(2);
    expect(low.map((s) => +s.z.toFixed(1))).toEqual([2]);
    expect(advice).toMatch(/recess round the screen/);
    expect(advice).toMatch(/two board posts/);
    expect(advice).toMatch(/allowed everywhere/);
  }, 120_000);

  it("a 120 mm bed names what is too big with its size, and fails the bed check", () => {
    const small = { ...doc, printer: { ...customPrinter(), bed: { x: 120, y: 120, z: 120 } } };
    const run = (d: ProjectDoc) =>
      runChecks({ doc: d, designName: "Bot", fitIssues: [], pinError: null, inventory: [], pieces: pieces.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume })) }).find((c) => c.id === "e.bed")!;
    expect(run(doc).status).toBe("unknown"); // it fits the generic bed, but nobody said that is the printer
    expect(run({ ...doc, printer: GENERIC_FDM }).status).toBe("pass");
    const c = run(small);
    expect(c.status).toBe("fail");
    expect(c.blocks).toBe(true);
    expect(c.detail).toMatch(styleId === "pod" ? /body \([\d.]+ × 141 × [\d.]+ mm\)/ : /body \(12[02] × [\d.]+ × 58 mm\)/);
  });

  it("the text names each piece, and a Pod's names nothing it doesn't have", () => {
    const text = out.get("print/PRINT-SETTINGS.txt") as string;
    for (const p of pieces) expect(text).toContain(`- ${p.name}: `);
    if (styleId === "pod") expect(text).not.toMatch(/head|neck|pin/i);
  });
});

describe("the pack contributor", () => {
  it("writes only inside print/, and what it writes is what ends up in the pack", async () => {
    const doc = bot("rounded-cube");
    for (const f of await pack.files(ctx(doc, FAKE_PIECES))) expect(mayWrite("e", f.path), f.path).toBe(true);
    const { names, text } = await unpack(await buildPack(doc, FAKE_PIECES, FAKE_FIRMWARE, {}));
    expect(names).not.toContain("PACK-ERRORS.txt");
    for (const n of ["body", "head", "neck", "back", "pin"]) expect(names).toContain(`print/${n}.stl`);
    const t = await text("print/PRINT-SETTINGS.txt");
    expect(t).toContain("head: as exported, open bottom on the bed");
    expect(t).toContain("estimate, not sliced");
  });

  /** A CAD worker that answers fit-test requests with one box, or with an error. */
  function fakeWorker(error?: string) {
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (e: { data: unknown }) => void;
        postMessage(m: { id: number }) {
          queueMicrotask(() => this.onmessage!({ data: error ? { id: m.id, ok: false, error } : { id: m.id, ok: true, coupons: [{ id: "board-corner", from: "body", positions: boxMesh([5, 5, 5], [15, 15, 15]), volume: 1000 }] } }));
        }
      },
    );
    vi.resetModules();
    return import("@/export/contrib/e");
  }
  it("adds the fit-test pieces where there is a CAD worker", async () => {
    const { pack: p } = await fakeWorker();
    const out = new Map((await p.files(ctx(bot("pod"), FAKE_PIECES.filter((x) => x.name === "body" || x.name === "back")))).map((f) => [f.path, f.data]));
    expect(boundsOf(readStl(out.get("print/coupons/board-corner.stl") as Uint8Array))).toEqual({ min: [0, 0, 0], max: [10, 10, 10] });
    expect(out.get("print/PRINT-SETTINGS.txt")).toContain("coupons/board-corner.stl");
  });
  it("a cut that fails costs the pack only the fit-test pieces, and the text says so", async () => {
    const { pack: p } = await fakeWorker("no solid");
    const out = new Map((await p.files(ctx(bot("pod"), FAKE_PIECES))).map((f) => [f.path, f.data]));
    expect([...out.keys()].some((k) => k.includes("coupons"))).toBe(false);
    expect(out.has("print/body.stl")).toBe(true);
    expect(out.get("print/PRINT-SETTINGS.txt")).toMatch(/couldn't be made/);
  });
});
