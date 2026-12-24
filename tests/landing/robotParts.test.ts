/** The robot on the page is cut open to show what is in it: every part with a place is drawn, where it really is. */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { placementsFor } from "@/geometry/fit";
import { BUTTON } from "@/geometry/kit/layout";
import { STYLES } from "@/geometry/styles";
import { buildRobot, type Look } from "@/landing/stage/robot";
import { STYLE_IDS, type FeatureId } from "@/model/ids";
import { designWith } from "../v1/_kit/docs";

const ALL: FeatureId[] = ["clock", "face", "reminders", "alarm-sound", "dismiss-button", "speech", "voice"];
const ALARM: FeatureId[] = ["clock", "face", "reminders", "alarm-sound", "dismiss-button"];
const m = () => new THREE.MeshStandardMaterial();
const look = { shell: m(), section: m(), slice: m(), sketch: m(), face: m() } as unknown as Look;

describe.each(STYLE_IDS.flatMap((s) => [[s, "speech", ALL], [s, "a buzzer", ALARM]] as const))("a %s with %s", (styleId, _what, features) => {
  const doc = designWith([...features], styleId);
  const placements = placementsFor(doc);
  const tri = { positions: new Float32Array([-60, -52, 0, 60, -52, 0, 0, 52, 120]), normals: new Float32Array(9) };
  const r = buildRobot({ id: "x", styleId, pivotZ: STYLES[styleId].pivotZ(doc.shell.params), placements, pins: doc.pins, pieces: { body: tri, back: tri, ...(styleId === "pod" ? {} : { head: tri, neck: tri }) } }, look);

  it("draws every part, inside the space it has", () => {
    for (const p of placements.filter((x) => !x.partId.startsWith("ips-"))) {
      const o = r.parts.get(p.partId);
      expect(o, p.partId).toBeDefined();
      const b = new THREE.Box3().setFromObject(o!);
      const { min, max } = p.box;
      // The page's axes: across, up, to the front.
      const want = { min: [min[0], min[2], -max[1]], max: [max[0], max[2], -min[1]] };
      b.min.toArray().forEach((v, k) => expect(v, `${p.partId} from ${k}`).toBeGreaterThan(want.min[k] - 2.1));
      b.max.toArray().forEach((v, k) => expect(v, `${p.partId} to ${k}`).toBeLessThan(want.max[k] + 2.1));
    }
  });
  it("draws the button's cap over the hole it comes through", () => {
    const { box } = placements.find((p) => p.partId === "button-adafruit-4431")!;
    expect(r.capAt[0]).toBeCloseTo((box.min[0] + box.max[0]) / 2, 5);
    expect(r.capAt[2]).toBeCloseTo(-(box.min[1] + BUTTON.front), 5);
  });
});
