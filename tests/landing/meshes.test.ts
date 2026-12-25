import { STUB } from "@/geometry/kit/layout";
import { POD } from "@/geometry/styles/pod";
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { HERO_PARAMS, heroProject, heroPieces, packPiece, unpackPiece, REACH, type LandingMesh } from "@/landing/meshData";
import { buildLandingMesh } from "@/landing/buildLandingMesh";
import { initCad } from "@/geometry/build";
import { checkFit } from "@/geometry/checks";
import { placementsIn } from "@/geometry/fit";
import { STYLES, NODDING_STYLES } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default as never, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

describe("hero params", () => {
  it("use the approved coral", () => expect(HERO_PARAMS.color).toBe("#e9603f"));
  it.each(STYLE_IDS)("fit every part in %s", (s) => {
    expect(checkFit(heroProject(s).parts, s, heroProject(s).shell.params)).toEqual([]);
  });
  it("the pod hero has no servo and uses the colour screen", () => {
    const ids = heroProject("pod").parts.map((p) => p.partId);
    expect(ids).toContain("ips-2.4-ili9341");
    expect(ids).not.toContain("servo-sg90");
    expect(heroProject("pod").shell.params).toEqual({ ...STYLES.pod.defaults, color: "#e9603f" });
    expect(heroPieces("pod")).toEqual(["body", "back", "frame"]);
    expect(heroPieces("rounded-cube")).toEqual(["body", "head", "neck", "back", "frame"]);
  });
  it("keep the board, screen and motor in the same place for both bodies with a head", () => {
    const at = (s: (typeof STYLE_IDS)[number], id: string) => placementsIn(s, heroProject(s).parts, heroProject(s).shell.params, "zones").find((p) => p.partId === id)?.box;
    expect(at("rounded-cube", "ips-2.4-ili9341")).toBeDefined();
    for (const s of NODDING_STYLES) {
      for (const id of ["esp32s3-waveshare", "servo-sg90"]) expect(at(s, id)).toEqual(at("rounded-cube", id));
      // The screen's height follows the neck: across and front to back it stays.
      const [a, b] = [at(s, "ips-2.4-ili9341")!, at("rounded-cube", "ips-2.4-ili9341")!];
      expect([...a.min.slice(0, 2), ...a.max.slice(0, 2)]).toEqual([...b.min.slice(0, 2), ...b.max.slice(0, 2)]);
    }
  });
});

describe("a packed piece", () => {
  it("keeps every corner to a hundredth of a millimetre, antennas included", () => {
    const at = [0, 1.504, -52.25, 61, -61, 178.8];
    const back = unpackPiece(packPiece(at, [0, 0, 1, 0, -1, 0], [0, 1, 0]));
    at.forEach((v, i) => expect(Math.abs(back.positions[i] - v)).toBeLessThanOrEqual(0.0051));
    expect(Array.from(back.normals)).toEqual([0, 0, 1, 0, -1, 0]);
    expect(Array.from(back.index)).toEqual([0, 1, 0]);
  });
  it("refuses a corner it can't hold, instead of wrapping it round to the other side", () => {
    expect(() => packPiece([0, 0, REACH + 1], [0, 0, 1], [0, 0, 0])).toThrow(/reaches past/);
  });
});

describe.each(STYLE_IDS)("prebuilt mesh %s", (s) => {
  it("the committed mesh has the hero pieces, standing on the bed at their real height", async () => {
    const committed = JSON.parse(await readFile(`public/landing/${s}.json`, "utf8")) as LandingMesh;
    expect(Object.keys(committed.pieces).sort()).toEqual([...heroPieces(s)].sort());
    const z = Object.values(committed.pieces).flatMap((p) => Array.from(unpackPiece(p!).positions).filter((_, i) => i % 3 === 2));
    const top = z.reduce((a, b) => Math.max(a, b));
    expect(z.reduce((a, b) => Math.min(a, b))).toBeCloseTo(0, 1);
    // The antennas lean, so their tips are a little below the box around them.
    expect(top).toBeLessThanOrEqual(STYLES[s].topZ(committed.params) + 0.1);
    // The Pod has no antennas: the ring round its button is its top, to the tenth of a millimetre.
    if (s === "pod") expect(top).toBeCloseTo(POD.foot + committed.params.height + STUB.h, 1);
    else expect(top).toBeGreaterThan(STYLES[s].topZ(committed.params) - 3);
  });
  it("includes the 2.4-inch screen on its board", async () => {
    const committed = JSON.parse(await readFile(`public/landing/${s}.json`, "utf8")) as LandingMesh;
    expect(committed.placements.map((p) => p.partId)).toContain("ips-2.4-ili9341");
  });
  it("matches what the CAD pipeline builds today (no drift)", async () => {
    const committed = JSON.parse(await readFile(`public/landing/${s}.json`, "utf8")) as LandingMesh;
    const fresh = await buildLandingMesh(s);
    expect(committed.hash).toBe(fresh.hash);
    expect(committed.params).toEqual(fresh.params);
  }, 60000);
});
