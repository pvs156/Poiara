/** The 3D stage can show any design's own bot, not only the landing page's three. */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildRobot, type Look, type RobotData } from "@/landing/stage/robot";
import { placementsFor } from "@/geometry/fit";
import { STYLES } from "@/geometry/styles";
import type { FeatureId } from "@/model/ids";
import { designWith } from "../v1/_kit/docs";

const mat = () => new THREE.MeshBasicMaterial();
const look = (): Look => ({ shell: mat(), sketch: new THREE.ShaderMaterial(), face: mat(), section: mat(), slice: mat() });
/** One triangle, 60 mm tall, Z up. */
const mesh = () => ({ positions: new Float32Array([-40, -30, 0, 40, -30, 0, 0, 30, 60]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]) });
const dataOf = (features: FeatureId[], pieces: RobotData["pieces"]): RobotData => {
  const doc = designWith(features, "rounded-cube");
  return { id: "x", styleId: "rounded-cube", pivotZ: STYLES["rounded-cube"].pivotZ(doc.shell.params), placements: placementsFor(doc), pins: doc.pins, pieces };
};

describe("a design's own bot", () => {
  it("is built from the CAD's triangles, turned to stand up, and leaves them as they were", () => {
    const body = mesh();
    const before = [...body.positions];
    const r = buildRobot(dataOf(["clock", "face"], { body }), look());
    expect(r.top).toBe(60);
    expect([...body.positions]).toEqual(before);
  });
  it("has no button and no plug where the design has none", () => {
    const r = buildRobot(dataOf(["clock"], { body: mesh() }), look());
    expect([r.cap, r.plug]).toEqual([null, null]);
  });
  it("has its button when the design has one", () => {
    expect(buildRobot(dataOf(["clock", "dismiss-button"], { body: mesh() }), look()).cap).not.toBeNull();
  });
  it("stands without a screen", () => {
    const data = dataOf(["clock"], { body: mesh() });
    const r = buildRobot({ ...data, placements: data.placements.filter((p) => p.partId !== "ips-2.4-ili9341") }, look());
    expect(r.panel.children).toHaveLength(0);
    r.drawWires(8, 0, 0);
    expect(r.wires.children).toHaveLength(0);
  });
});
