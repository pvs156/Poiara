import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { assignPins, powerWire } from "@/derive/assignPins";
import { deriveFor } from "@/derive/design";
import { deriveProject } from "@/ui/derive";
import { exportBlockers } from "@/ui/workspace/blockers";
import { placementsFor } from "@/geometry/fit";
import { wireEnds } from "@/ui/wireEnds";
import { STYLES } from "@/geometry/styles";
import type { FeatureId } from "@/model/ids";

const POWER_PARTS = ["usbc-power-in", "power-hub", "adapter-usbc-5v3a"];
const FEATURES: FeatureId[] = ["clock", "face", "nod", "alarm-sound"];

/** A Classic built before the power hub: no hub, USB-C input or adapter, power on the board's own pins. */
function builtClassic(): ProjectDoc {
  const p = newProject("built bot");
  p.shell = { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults } };
  p.features = FEATURES.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(FEATURES, "rounded-cube").filter((l) => !POWER_PARTS.includes(l.partId));
  p.pins = assignPins(p.parts);
  return { ...p, layout: "legacy", installedAt: "2026-12-01T00:00:00.000Z", guide: { completed: ["kit", "print", "flash", "test"], current: 9 } };
}

describe("a built design from before the power hub", () => {
  it("wires power to the board's own pins when the parts have no hub", () => {
    const d = builtClassic();
    expect(d.pins.some((p) => p.boardPin.startsWith("HUB-"))).toBe(false);
    expect(d.pins.filter((p) => p.partId === "servo-sg90" && p.partPin === "V+").map((p) => p.boardPin)).toEqual(["5V"]);
    expect(powerWire("servo-sg90", "GND", "gnd", false)).toBe("GND");
  });

  it("removing a feature keeps it exportable, with no power parts and no HUB-* pins", () => {
    const d = builtClassic();
    const next = { ...d, ...deriveFor(d, ["clock", "face", "nod"], "rounded-cube").patch };
    expect(next.features.map((f) => f.id)).toEqual(["clock", "face", "nod"]);
    expect(next.parts.map((l) => l.partId).filter((id) => POWER_PARTS.includes(id))).toEqual([]);
    expect(next.pins.some((p) => p.boardPin.startsWith("HUB-"))).toBe(false);
    const derived = deriveProject(next);
    expect(derived.issues).toEqual([]);
    expect(exportBlockers(derived)).toEqual([]);
  });

  it("its 3D wire ends land on the board's header rows", () => {
    const d = builtClassic();
    const next = { ...d, ...deriveFor(d, ["clock", "face", "nod"], "rounded-cube").patch };
    const placements = placementsFor(next);
    const board = placements.find((p) => p.partId === "esp32s3-devkitc1")!.box;
    const ends = wireEnds(next.pins, placements);
    next.pins.forEach((p, i) => {
      const w = ends[i];
      expect(w.to[2]).toBeCloseTo(board.min[2]);
      // power and ground on the left header row, signals on the right
      const power = ["5V", "3V3", "GND"].includes(p.boardPin);
      expect(w.to[0], `${p.partId} ${p.partPin}`).toBeCloseTo(power ? board.min[0] + 1.3 : board.max[0] - 1.3);
    });
    expect(next.pins.filter((p) => p.partId === "servo-sg90" && p.partPin === "V+").map((p) => p.boardPin)).toEqual(["5V"]);
  });

  it("a zones design still gets the hub, the USB-C input and the adapter", () => {
    const d = { ...builtClassic(), layout: "zones" as const, installedAt: undefined, guide: { completed: [], current: 0 } };
    const next = { ...d, ...deriveFor(d, ["clock", "face", "nod"], "rounded-cube").patch };
    for (const id of POWER_PARTS) expect(next.parts.map((l) => l.partId)).toContain(id);
    expect(next.pins.some((p) => p.boardPin.startsWith("HUB-"))).toBe(true);
  });
});
