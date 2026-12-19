import { describe, it, expect, vi } from "vitest";
import ReactThreeTestRenderer from "@react-three/test-renderer";
import * as THREE from "three";
import { Wire } from "@/ui/parts3d";

function tube(r: Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>) {
  return r.scene.findAll((n) => (n.instance as THREE.Mesh).geometry instanceof THREE.TubeGeometry)[0].instance as THREE.Mesh;
}

describe("Wire", () => {
  it("keeps the same tube when re-rendered with equal points (body switch)", async () => {
    const r = await ReactThreeTestRenderer.create(<Wire from={[0, 0, 0]} to={[10, 0, 0]} color="red" />);
    const first = tube(r).geometry;
    await r.update(<Wire from={[0, 0, 0]} to={[10, 0, 0]} color="red" />);
    expect(tube(r).geometry).toBe(first);
  });
  it("disposes the old tube when the points really change", async () => {
    const r = await ReactThreeTestRenderer.create(<Wire from={[0, 0, 0]} to={[10, 0, 0]} color="red" />);
    const first = tube(r).geometry;
    const spy = vi.spyOn(first, "dispose");
    await r.update(<Wire from={[0, 0, 0]} to={[20, 0, 0]} color="red" />);
    expect(tube(r).geometry).not.toBe(first);
    expect(spy).toHaveBeenCalled();
  });
});
