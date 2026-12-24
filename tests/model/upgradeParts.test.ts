/** Saved designs from before the current parts: moved when nothing has been built or bought, left alone otherwise. */
import { describe, expect, it } from "vitest";
import { ProjectDocSchema, type ProjectDoc } from "@/model/project";
import { isKit } from "@/geometry/kit/layout";
import { isOlder } from "@/catalog/roles";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import { checkFit } from "@/geometry/checks";
import { STYLES } from "@/geometry/styles";
import { STYLE_IDS, type FeatureId, type PartId } from "@/model/ids";
import { isBuilt } from "@/model/built";
import { keepsItsParts, moveToToday, upgradeSaved } from "@/model/upgradeParts";
import { buildGuide } from "@/guide/steps";
import { settingsFor } from "@/firmware/settings";
import { olderWith } from "../v1/_kit/docs";

const NOW = "2026-12-23T12:00:00.000Z";
const FEATURES: FeatureId[] = ["clock", "face", "reminders", "alarm-sound", "dismiss-button"];
const ids = (d: Pick<ProjectDoc, "parts">) => d.parts.map((l) => l.partId);
const onScreen = (d: ProjectDoc, screen: PartId): ProjectDoc => {
  const parts = d.parts.map((l) => (l.partId === "ips-2.4-st7789" ? { ...l, partId: screen } : l));
  return { ...d, parts, pins: assignPins(parts) };
};
const old = olderWith(FEATURES);

describe("an unbuilt design with nothing bought", () => {
  it.each(STYLE_IDS)("%s: moves to today's parts, in a body they fit", (styleId) => {
    const d = { ...olderWith(FEATURES, styleId), firmware: { status: "ok" as const, files: { "main.cpp": "// old" } } };
    expect(isOlder(d.parts)).toBe(true);
    const up = upgradeSaved(d, NOW);
    expect(up.parts).toEqual(selectParts(FEATURES, styleId));
    expect(up.pins).toEqual(assignPins(up.parts));
    expect(checkFit(up.parts, styleId, up.shell.params)).toEqual([]);
    expect(up.shell.params.color).toBe(d.shell.params.color);
    expect(up.features).toEqual(d.features);
    expect(up.prompt).toBe(d.prompt);
    expect(up.firmware).toEqual({ status: "none", files: {} });
    expect(up.partsUpgradedAt).toBe(NOW);
    expect(upgradeSaved(up, "2027-01-01T00:00:00.000Z")).toBe(up);
  });
  it("moves one on a still older screen, and one from before the power hub", () => {
    for (const d of [onScreen(old, "oled-1.3-sh1106"), onScreen(old, "ips-1.69-st7789"), { ...old, parts: selectParts(FEATURES, "rounded-cube", { older: true, power: false }) }])
      expect(isKit(upgradeSaved(d, NOW).parts)).toBe(true);
  });
  it("makes a small old body as big as the parts need, with the edges every new body has", () => {
    const small = { ...old, shell: { styleId: "rounded-cube" as const, params: { ...old.shell.params, width: 80, depth: 80, height: 42, headHeight: 52, cornerRadius: 24, edgeRadius: undefined } } };
    const p = upgradeSaved(small, NOW).shell.params;
    expect(checkFit(selectParts(FEATURES), "rounded-cube", p)).toEqual([]);
    expect(p.cornerRadius).toBe(STYLES["rounded-cube"].defaults.cornerRadius);
    expect(p.edgeRadius).toBe(STYLES["rounded-cube"].defaults.edgeRadius);
  });
  it("a look at the guide's first pages is not a start", () => {
    for (const currentId of ["kit", "prep"]) expect(isKit(upgradeSaved({ ...old, guide: { completed: [], current: 1 }, commission: { currentId } }, NOW).parts), currentId).toBe(true);
  });
});

describe("a design that is left exactly as it is", () => {
  const bought = (status: "ordered" | "received" | "verified" | "mismatch"): ProjectDoc => ({ ...old, sourcing: { lines: { "ips-2.4-st7789": { status, qty: 1, specRev: 1, updatedAt: NOW } } } });
  const chosen: ProjectDoc = { ...onScreen(old, "ips-1.69-st7789"), substitutes: [{ from: "ips-2.4-st7789", to: "ips-1.69-st7789", at: NOW }] };
  it.each([
    ["installed", { ...old, installedAt: NOW }],
    ["built, by its guide", { ...old, guide: { completed: ["test"], current: 9 } }],
    ["in the layout old built bots keep", { ...old, layout: "legacy" as const }],
    ["with a part ordered", bought("ordered")],
    ["with a part received", bought("received")],
    ["with a part checked", bought("verified")],
    ["with its screen chosen on purpose", chosen],
    ["with the parts in hand: the guide's first step is ticked", { ...old, guide: { completed: ["kit"], current: 1 } }],
    ["with its wiring under way", { ...old, commission: { currentId: "wire-ips-2.4-st7789", op: 2 } }],
    ["with a check answered", { ...old, guide: { completed: [], current: 0, tests: { time: { answer: "no" as const, fp: "0" } } } }],
    ["with something the bot reported", { ...old, commission: { checks: { "device.wifi": { status: "fail" as const, source: "device" as const, fp: "0", at: NOW } } } }],
    ["without parts", { ...old, parts: [], pins: [] }],
  ])("%s", (_what, d) => expect(upgradeSaved(d, NOW)).toBe(d));
  it("a part that turned out wrong is not a purchase", () => expect(keepsItsParts(bought("mismatch"))).toBe(false));
  it("a built bot on the old screen is still installed for that screen", () => {
    const d = { ...onScreen(old, "oled-1.3-sh1106"), installedAt: NOW };
    expect(settingsFor(upgradeSaved(d, NOW)).display).toBe("oled-1.3");
  });
  it("can be moved when the person asks: the swap for the old screen goes with it", () => {
    const next = { ...chosen, ...moveToToday(chosen) };
    expect(ids(next)).toEqual(ids({ parts: selectParts(FEATURES) }));
    expect(next.substitutes).toEqual([]);
  });
});

describe("isBuilt", () => {
  it("is true once it is installed, or its guide got as far as the install", () => {
    expect(isBuilt(old)).toBe(false);
    expect(isBuilt({ ...old, installedAt: NOW })).toBe(true);
    for (const d of [old, upgradeSaved(old, NOW)]) {
      const steps = buildGuide(d).map((s) => s.id);
      const flash = steps.indexOf("flash");
      for (const [i, id] of steps.entries()) expect(isBuilt({ ...d, guide: { completed: [id], current: 0 } }), id).toBe(i >= flash);
    }
  });
});

it("a saved design keeps the date it was moved, and reads without one", () => {
  const up = upgradeSaved(old, NOW);
  expect(ProjectDocSchema.parse(JSON.parse(JSON.stringify(up)))).toMatchObject({ partsUpgradedAt: NOW });
  expect(ProjectDocSchema.safeParse(JSON.parse(JSON.stringify(old))).success).toBe(true);
});
