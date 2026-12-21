import { describe, it, expect } from "vitest";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { STYLES } from "@/geometry/styles";
import { upgradePower, upgradeSaved } from "@/model/upgradePower";
import type { FeatureId } from "@/model/ids";

const NOW = "2026-12-21T12:00:00.000Z";
const FEATURES: FeatureId[] = ["clock", "face", "nod", "alarm-sound"];
const POWER_PARTS = ["usbc-power-in", "power-hub", "adapter-usbc-5v3a"];
const ids = (d: ProjectDoc) => d.parts.map((l) => l.partId);

/** An unbuilt design saved before the power hub: servo and amp on the board's single 5V pin. */
function oldDesign(extra: Partial<ProjectDoc> = {}): ProjectDoc {
  const p = newProject("old bot");
  p.shell = { styleId: "rounded-cube", params: { ...STYLES["rounded-cube"].defaults, width: 90 } };
  p.features = FEATURES.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(FEATURES, "rounded-cube", { power: false });
  p.pins = assignPins(p.parts);
  p.firmware = { status: "ok", files: { "main.cpp": "// old" } };
  return { ...p, ...extra };
}

describe("upgradePower", () => {
  it("gives an unbuilt old design the hub, the USB-C input and the adapter, wired through the hub, at the same size", () => {
    const d = oldDesign();
    expect(d.pins.some((p) => p.boardPin.startsWith("HUB-"))).toBe(false);
    const up = upgradePower(d, NOW);
    for (const id of POWER_PARTS) expect(ids(up)).toContain(id);
    expect(up.pins.filter((p) => p.partId === "servo-sg90" && p.partPin === "V+").map((p) => p.boardPin)).toEqual(["HUB-5V"]);
    expect(up.shell).toEqual(d.shell);
    expect(up.features).toEqual(d.features);
    expect(up.powerUpgradedAt).toBe(NOW);
  });

  it("leaves a built design, a legacy one, an empty one and an upgraded one as they are", () => {
    const built = oldDesign({ installedAt: "2026-12-01T00:00:00.000Z" });
    expect(upgradePower(built, NOW)).toBe(built);
    const legacy = oldDesign({ layout: "legacy" });
    expect(upgradePower(legacy, NOW)).toBe(legacy);
    const empty = newProject("nothing yet");
    expect(upgradePower(empty, NOW)).toBe(empty);
    const once = upgradePower(oldDesign(), NOW);
    expect(upgradePower(once, "2027-01-01T00:00:00.000Z")).toBe(once);
  });

  it("upgradeSaved marks a design moved to the new screen as powered through the hub too", () => {
    const d = oldDesign();
    d.parts = d.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: "oled-1.3-sh1106" as const } : l));
    d.pins = assignPins(d.parts);
    const up = upgradeSaved(d, NOW);
    expect(ids(up)).toContain("ips-2.4-st7789");
    for (const id of POWER_PARTS) expect(ids(up)).toContain(id);
    expect(up.screenUpgradedAt).toBe(NOW);
    expect(up.powerUpgradedAt).toBe(NOW);
    expect(upgradeSaved(up, NOW)).toBe(up);
  });
});
