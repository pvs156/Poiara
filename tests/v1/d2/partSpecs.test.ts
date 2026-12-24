/** Item 11, scope 1: what to buy, what to refuse, and what to look at when it arrives. */
import { describe, it, expect } from "vitest";
import { PARTS, getPart } from "@/catalog/parts";
import { PART_IDS } from "@/model/ids";
import { partSpec } from "@/catalog/partSpecs";
import { buildGuide } from "@/guide/steps";
import { partDrawing } from "@/sourcing/drawing";
import { SOLDER_TEXT } from "@/sourcing/solder";
import { olderWith as designWith } from "../_kit/docs";

const NOMINAL = "nominal, measure it";

const approved = PARTS.filter((p) => p.approved);
const textOf = (id: (typeof PART_IDS)[number]) => {
  const s = partSpec(id)!;
  return [...s.mustMatch, ...s.rejectIf, ...s.checks.map((c) => c.text)].join("\n");
};

describe("part specs", () => {
  it.each(approved.map((p) => p.id))("%s has a must-match bullet, a reject note, a soldering value, a revision and a receiving check", (id) => {
    const s = partSpec(id)!;
    expect(s).not.toBeNull();
    expect(s.mustMatch.length).toBeGreaterThan(0);
    expect(s.rejectIf.length).toBeGreaterThan(0);
    expect(["none", "may-need", "needs"]).toContain(s.solder);
    expect(s.specRev).toBeGreaterThanOrEqual(1);
    expect(s.checks.length).toBeGreaterThan(0);
  });
  it("check ids are unique within a part and stable-looking, and every check is a statement that can be answered yes", () => {
    for (const p of PARTS) {
      const checks = partSpec(p.id)?.checks ?? [];
      expect(new Set(checks.map((c) => c.id)).size, p.id).toBe(checks.length);
      for (const c of checks) {
        expect(c.id, p.id).toMatch(/^[a-z0-9-]{2,30}$/);
        expect(c.text.length, p.id).toBeGreaterThan(8);
      }
    }
  });
  it("the board's spec names its USB connector and its memory variant, and refuses the wrong connector", () => {
    const s = partSpec("esp32s3-devkitc1")!;
    expect(s.mustMatch.join("\n")).toMatch(/USB-C/);
    expect(s.mustMatch.join("\n")).toMatch(/N8R8/);
    expect(s.rejectIf.join("\n")).toMatch(/Micro-USB/);
    expect(s.checks.map((c) => c.id)).toEqual(expect.arrayContaining(["usb-c", "memory"]));
  });
  it("the screen's spec names its driver, its size, its header side and its eight pin labels", () => {
    const text = partSpec("ips-2.4-st7789")!.mustMatch.join("\n");
    expect(text).toMatch(/ST7789/);
    expect(text).toMatch(/2\.4/);
    expect(text).toMatch(/70 × 43/);
    expect(text).toMatch(/left/);
    const labels = getPart("ips-2.4-st7789").pins.map((p) => p.name);
    expect(labels).toHaveLength(8);
    for (const l of labels) expect(text).toContain(l);
  });
  it("every size in a spec is the catalogue's own and is marked as nominal", () => {
    for (const p of PARTS) {
      const sizes = (partSpec(p.id)?.mustMatch ?? []).filter((b) => b.startsWith("Size:"));
      if (p.size[0] === 0) expect(sizes, p.id).toEqual([]);
      else {
        expect(sizes, p.id).toHaveLength(1);
        expect(sizes[0], p.id).toContain(NOMINAL);
        expect(sizes[0], p.id).toContain(`${p.size[0]} × ${p.size[1]}`);
      }
    }
  });
  it("the power parts say what the catalogue says they must: 5.1k resistors, 3 A, screw terminals, header rows", () => {
    expect(textOf("usbc-power-in")).toMatch(/5\.1k/);
    expect(textOf("usbc-power-in")).toMatch(/3 A/);
    expect(textOf("power-hub")).toMatch(/3 A/);
    expect(textOf("power-hub")).toMatch(/pin header/i);
    expect(textOf("adapter-usbc-5v3a")).toMatch(/5V 3A/);
    expect(textOf("wires-dupont-ff-20")).toMatch(/female/);
    expect(textOf("screws-m2x8")).toMatch(/M2/);
  });
  it("a fact that is not in the catalogue is one the guide states, or it is not here", () => {
    // Nothing in the repository says these, so no spec may.
    expect(textOf("button-tact-12mm")).not.toMatch(/click|spring|stays down/i);
    expect(textOf("buzzer-passive-12mm")).not.toMatch(/marked/i);
    const guide = JSON.stringify(buildGuide(designWith(["clock", "face", "nod", "alarm-sound"])));
    expect(guide).toContain("+ leg (the longer one)");
    expect(partDrawing("buzzer-passive-12mm")).toContain("the longer one is +");
    expect(guide).toContain("BL, BLK and LED all mean the backlight");
  });
  it("claims nothing about a physical test, and never promises a solder-free part", () => {
    for (const p of PARTS) expect(textOf(p.id), p.id).not.toMatch(/\b(tested|verified|qualified)\b/i);
    for (const t of Object.values(SOLDER_TEXT)) expect(`${t.badge} ${t.note}`).not.toMatch(/no soldering|\b(tested|verified)\b/i);
  });
});
