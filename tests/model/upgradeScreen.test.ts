import { describe, it, expect } from "vitest";
import { newProject, ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { checkFit, requiredNeckGap } from "@/geometry/checks";
import { STYLES, minimums } from "@/geometry/styles";
import type { FeatureId, PartId, StyleId } from "@/model/ids";
import { isBuilt, upgradeScreen } from "@/model/upgradeScreen";
import { buildGuide } from "@/guide/steps";
import { settingsFor } from "@/firmware/settings";

const NOW = "2026-12-20T12:00:00.000Z";

/** A design saved before the 2.4-inch screen: the style's parts with the old screen in place of the new one. */
function oldDesign(styleId: StyleId, screen: PartId, features: FeatureId[]): ProjectDoc {
  const p = newProject("old bot");
  p.shell = { styleId, params: { ...STYLES[styleId].defaults, edgeRadius: undefined } };
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features, styleId).map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: screen } : l));
  p.pins = assignPins(p.parts);
  p.firmware = { status: "ok", files: { "main.cpp": "// old" } };
  return p;
}

const oledClassic = oldDesign("rounded-cube", "oled-1.3-sh1106", ["clock", "face", "nod", "reminders"]);
const old = oledClassic.shell.params;
const ids = (d: ProjectDoc) => d.parts.map((l) => l.partId);

describe("isBuilt", () => {
  it("is true with installedAt or a finished test step, false otherwise", () => {
    expect(isBuilt(oledClassic)).toBe(false);
    expect(isBuilt({ ...oledClassic, installedAt: "2026-12-01T00:00:00Z" })).toBe(true);
    expect(isBuilt({ ...oledClassic, guide: { completed: ["print", "test"], current: 9 } })).toBe(true);
    expect(isBuilt({ ...oledClassic, guide: { completed: ["print"], current: 3 } })).toBe(false);
  });
});

describe("old bots built before installedAt", () => {
  /** Every guide step id, in order, up to and including `last`. */
  const upTo = (d: ProjectDoc, last: string) => {
    const ids = buildGuide(d).map((s) => s.id);
    return ids.slice(0, ids.indexOf(last) + 1);
  };

  it("counts the install step or any later step as built", () => {
    const ids = buildGuide(oledClassic).map((s) => s.id);
    for (const id of ids.slice(ids.indexOf("flash"))) expect(isBuilt({ ...oledClassic, guide: { completed: [id], current: 0 } }), id).toBe(true);
    for (const id of ids.slice(0, ids.indexOf("flash"))) expect(isBuilt({ ...oledClassic, guide: { completed: [id], current: 0 } }), id).toBe(false);
  });

  it("leaves an old OLED design whose guide got as far as the install alone", () => {
    const d = { ...oledClassic, guide: { completed: upTo(oledClassic, "flash"), current: 8 } };
    expect(d.guide.completed).toContain("kit");
    expect(d.guide.completed).not.toContain("test");
    expect(upgradeScreen(d, NOW)).toBe(d);
  });

  it("still upgrades one that only got as far as printing", () => {
    const d = { ...oledClassic, guide: { completed: ["kit", "print"], current: 1 } };
    expect(ids(upgradeScreen(d, NOW))).toContain("ips-2.4-st7789");
  });

  it("reinstalling an old built OLED bot still writes OLED settings", () => {
    const d = { ...oledClassic, guide: { completed: upTo(oledClassic, "flash"), current: 8 } };
    expect(settingsFor(upgradeScreen(d, NOW)).display).toBe("oled-1.3");
  });
});

describe("upgradeScreen", () => {
  it("leaves an installed OLED design alone", () => {
    const d = { ...oledClassic, installedAt: "2026-12-01T00:00:00Z" };
    expect(upgradeScreen(d, NOW)).toBe(d);
  });

  it("leaves a design whose guide is finished alone", () => {
    const d = { ...oledClassic, guide: { completed: ["test"], current: 9 } };
    expect(upgradeScreen(d, NOW)).toBe(d);
  });

  it("moves an unbuilt OLED Classic (r 12, w 80) to the 2.4-inch screen and a body that fits", () => {
    const u = upgradeScreen({ ...oledClassic, shell: { styleId: "rounded-cube", params: { ...old, width: 80, cornerRadius: 12 } } }, NOW);
    expect(ids(u)).toContain("ips-2.4-st7789");
    expect(ids(u)).not.toContain("oled-1.3-sh1106");
    expect(checkFit(u.parts, "rounded-cube", u.shell.params)).toEqual([]);
    // The body grows evenly: one factor on every size.
    const s = u.shell.params.width / 80;
    expect(s).toBeGreaterThan(1);
    for (const k of ["depth", "height", "headHeight"] as const) expect(u.shell.params[k] / old[k], k).toBeCloseTo(s, 3);
    // Its own corners, not the rounder ones of a new body, and no soft finish.
    expect(u.shell.params.cornerRadius).toBe(12);
    expect(u.shell.params.edgeRadius).toBeUndefined();
    expect(u.shell.params.color).toBe(old.color);
    expect(u.pins).toEqual(assignPins(u.parts));
    expect(u.pins.some((p) => p.partId === "oled-1.3-sh1106")).toBe(false);
    expect(u.screenUpgradedAt).toBe(NOW);
    expect(u.firmware).toEqual({ status: "none", files: {} });
    expect(u.features).toEqual(oledClassic.features);
    expect(u.prompt).toBe(oledClassic.prompt);
  });

  it("keeps a smaller corner radius and a body already bigger than the minimums", () => {
    const big = { ...old, width: 120, depth: 110, height: 80, headHeight: 90, cornerRadius: 3 };
    const u = upgradeScreen({ ...oledClassic, shell: { styleId: "rounded-cube", params: big } }, NOW);
    // Its sizes stay; only the neck gap rises (to the next 0.5 mm), as the 110 mm-deep head would clip the body
    // at the end of a nod (the old rules missed it).
    expect(u.shell.params).toEqual({ ...big, neckGap: 18 });
    expect(requiredNeckGap("rounded-cube", big)).toBeGreaterThan(big.neckGap);
    expect(checkFit(u.parts, "rounded-cube", u.shell.params)).toEqual([]);
  });

  it("moves an unbuilt OLED Retro TV too", () => {
    const d = oldDesign("retro-tv", "oled-1.3-sh1106", ["clock", "face", "nod", "reminders"]);
    const u = upgradeScreen({ ...d, shell: { styleId: "retro-tv", params: { ...d.shell.params, width: 76, cornerRadius: 14, headHeight: 44 } } }, NOW);
    expect(ids(u)).toContain("ips-2.4-st7789");
    expect(checkFit(u.parts, "retro-tv", u.shell.params)).toEqual([]);
  });

  it("moves an unbuilt 1.69-inch Pod too", () => {
    const d = oldDesign("pod", "ips-1.69-st7789", ["clock", "face", "speech"]);
    const u = upgradeScreen({ ...d, shell: { styleId: "pod", params: { ...d.shell.params, width: 60, height: 60, cornerRadius: 24 } } }, NOW);
    expect(ids(u)).toContain("ips-2.4-st7789");
    expect(ids(u)).not.toContain("ips-1.69-st7789");
    expect(checkFit(u.parts, "pod", u.shell.params)).toEqual([]);
    expect(u.shell.params.cornerRadius).toBe(STYLES.pod.defaults.cornerRadius);
    const m = minimums("pod", u.parts);
    expect(u.shell.params.width).toBeGreaterThanOrEqual(m.width!);
    expect(u.screenUpgradedAt).toBe(NOW);
    expect(u.firmware.status).toBe("none");
  });

  it("doesn't touch a design with no screen", () => {
    const p = newProject("chime");
    p.features = [{ id: "alarm-sound", enabled: true }];
    p.parts = selectParts(["alarm-sound"]);
    p.pins = assignPins(p.parts);
    expect(upgradeScreen(p, NOW)).toBe(p);
  });

  it("doesn't touch a design already on the 2.4-inch screen", () => {
    const p = oldDesign("rounded-cube", "ips-2.4-st7789", ["clock", "face"]);
    expect(upgradeScreen(p, NOW)).toBe(p);
  });
});

describe("ProjectDoc", () => {
  it("keeps installedAt and screenUpgradedAt, and still reads designs without them", () => {
    const d = { ...oledClassic, installedAt: "2026-12-01T00:00:00Z", screenUpgradedAt: NOW };
    expect(ProjectDocSchema.parse(JSON.parse(JSON.stringify(d)))).toMatchObject({ installedAt: d.installedAt, screenUpgradedAt: NOW });
    expect(ProjectDocSchema.safeParse(JSON.parse(JSON.stringify(oledClassic))).success).toBe(true);
  });
});
