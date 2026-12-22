/** The light's shadow area holds the whole bot. The default one is 10 mm wide, and its edge drew a dark patch on a Pod. */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";
import { shadowFor } from "@/ui/Viewer";

describe("the shadow area", () => {
  const sizes = [...STYLE_IDS.map((id) => ({ id: id as string, size: { ...STYLES[id].defaults, top: STYLES[id].topZ(STYLES[id].defaults) } })), { id: "the largest", size: { width: 160, depth: 160, height: 160, top: 320 } }];
  it.each(sizes)("holds $id, also pulled apart", ({ size }) => {
    const s = shadowFor(size);
    const cam = new THREE.OrthographicCamera(-s.half, s.half, s.half, -s.half, s.near, s.far);
    cam.position.set(...s.position);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const { width: w, depth: d, top } = size;
    for (const x of [-w / 2, w / 2 + 27]) for (const y of [-d / 2, d / 2 + 52]) for (const z of [0, top + 45]) {
      const p = new THREE.Vector3(x, y, z).project(cam);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThanOrEqual(1);
    }
  });
  it("moves off the surface by more than one shadow pixel, so a wall doesn't stripe itself", () => {
    for (const { size } of sizes) {
      const s = shadowFor(size);
      expect(s.normalBias).toBeGreaterThan((2 * s.half) / s.mapSize);
      expect(s.normalBias).toBeLessThan(2); // thinner than a wall
    }
  });
});
