import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { HERO_PARAMS, heroProject, encodeF32, decodeF32, type LandingMesh } from "@/landing/meshData";
import { buildLandingMesh } from "@/landing/buildLandingMesh";
import { initCad } from "@/geometry/build";
import { checkFit } from "@/geometry/checks";
import { STYLES, NODDING_STYLES } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";

const require = createRequire(import.meta.url);
beforeAll(async () => {
  await initCad((await import("replicad-opencascadejs")).default as never, require.resolve("replicad-opencascadejs/wasm"));
}, 60000);

describe("hero params", () => {
  it("use the approved coral", () => expect(HERO_PARAMS.color).toBe("#e9603f"));
  it.each(NODDING_STYLES)("fit every part in %s", (s) => {
    expect(checkFit(heroProject(s).parts, s, HERO_PARAMS)).toEqual([]);
  });
  it("keep the board, display and servo in the same place for every style", () => {
    const at = (s: (typeof STYLE_IDS)[number], id: string) => STYLES[s].layout(heroProject(s).parts, HERO_PARAMS).find((p) => p.partId === id)!.box;
    for (const id of ["esp32s3-devkitc1", "oled-1.3-sh1106", "servo-sg90"]) expect(at("retro-tv", id)).toEqual(at("rounded-cube", id));
  });
});

describe("float encoding", () => {
  it("round-trips", () => {
    const x = new Float32Array([0, 1.5, -2.25, 3e-4]);
    expect(Array.from(decodeF32(encodeF32(x)))).toEqual(Array.from(x));
  });
});

describe.each(NODDING_STYLES)("prebuilt mesh %s", (s) => {
  it("matches what the CAD pipeline builds today (no drift)", async () => {
    const fresh = await buildLandingMesh(s);
    const committed = JSON.parse(await readFile(`public/landing/${s}.json`, "utf8")) as LandingMesh;
    expect(committed.hash).toBe(fresh.hash);
    expect(Object.keys(committed.pieces).sort()).toEqual(["back", "body", "head", "neck"]);
    expect(committed.firmware).toBe(fresh.firmware);
    expect(committed.firmware).toContain("setup_nod");
    // The universal firmware: features switch on at run time, no compile-time flags.
    expect(committed.firmware).toContain("S.has(");
    expect(committed.firmware).not.toContain("#if HAS_");
  }, 120000);
});
