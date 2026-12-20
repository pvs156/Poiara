import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId } from "@/model/ids";

function project(features: FeatureId[]): ProjectDoc {
  const p = newProject("desk bot");
  p.features = features.map((id) => ({ id, enabled: true }));
  p.parts = selectParts(features);
  p.pins = assignPins(p.parts);
  return p;
}
const ALL: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];

describe("buildGuide", () => {
  it("has the 12 spec sections in order for the desk bot", () => {
    const steps = buildGuide(project(ALL));
    const sections = [...new Set(steps.map((s) => s.section))];
    expect(sections).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(steps.map((s) => s.title)).toEqual([
      "Check your kit",
      "Prepare the printed pieces",
      "Mount the ESP32 board",
      "Mount the display",
      "Wire the display",
      "Wire the buzzer",
      "Wire the button",
      "Mount and wire the servo",
      "Install the software",
      "Connect to Wi-Fi",
      "Centre the servo and attach the head",
      "Close the shell",
      "Test it",
    ]);
  });
  it("highlights exactly each part's wires on its wiring step", () => {
    const p = project(ALL);
    for (const s of buildGuide(p).filter((s) => s.scene.highlightPins?.length)) {
      const part = s.scene.highlightPins![0].partId;
      expect(s.scene.highlightPins).toEqual(p.pins.filter((x) => x.partId === part));
    }
  });
  it("warns about 3V3 on the display and 5V on the servo", () => {
    const steps = buildGuide(project(ALL));
    expect(steps.find((s) => s.id === "wire-oled-1.3-sh1106")!.warning).toMatch(/VCC goes to 3V3, not 5V/);
    expect(steps.find((s) => s.id === "servo")!.instructions.join(" ")).toMatch(/5V/);
  });
  it("step 8 flashes and step 9 is Wi-Fi", () => {
    const steps = buildGuide(project(ALL));
    expect(steps.find((s) => s.section === 8)!.action).toBe("flash");
    expect(steps.find((s) => s.section === 9)!.action).toBe("wifi");
    expect(steps.find((s) => s.section === 12)!.action).toBe("test");
  });
  it("omits servo steps and the nod test without the nod feature", () => {
    const p = project(["clock", "face"]);
    const steps = buildGuide(p);
    expect(steps.some((s) => s.id === "servo" || s.id === "head")).toBe(false);
    expect(testsFor(p).some((t) => t.id === "nod")).toBe(false);
    expect(testsFor(p).some((t) => t.id === "time")).toBe(true);
  });
  it("the kit step links every part to the project's country", () => {
    const p = { ...project(ALL), region: "FR" as const };
    const buy = buildGuide(p).find((s) => s.id === "kit")!.buy!;
    expect(buy).toHaveLength(p.parts.length);
    for (const b of buy) expect(b.links[0].url).toMatch(/^https:\/\/www\.amazon\.fr\//);
  });
  it("the kit step uses amazon.com when no region is set", () => {
    const buy = buildGuide(project(ALL)).find((s) => s.id === "kit")!.buy!;
    expect(buy[0].links[0].url).toMatch(/^https:\/\/www\.amazon\.com\//);
  });
  it("every test has troubleshooting for a No", () => {
    for (const t of testsFor(project(ALL))) expect(t.onNo.length).toBeGreaterThan(0);
  });
});

describe("offlineGuideHtml", () => {
  it("is one self-contained file with every step title", () => {
    const p = project(ALL);
    const steps = buildGuide(p);
    const html = offlineGuideHtml(p, steps, {});
    for (const s of steps) expect(html).toContain(s.title);
    expect(html).not.toMatch(/src=["']https?:/);
    expect(html).not.toMatch(/<link[^>]+href=["']https?:/);
    for (const [, url] of html.matchAll(/href="(https?:[^"]+)"/g)) expect(url).toMatch(/^https:\/\/www\.(amazon\.[a-z.]+|aliexpress\.com)\//);
    expect(html).toMatch(/^<!doctype html>/i);
  });
  it("lists the kit's store links for the project's country", () => {
    const p = { ...project(ALL), region: "JP" as const };
    const html = offlineGuideHtml(p, buildGuide(p), {});
    expect(html).toContain("https://www.amazon.co.jp/s?k=");
    expect(html).toContain("aliexpress.com");
  });
  it("embeds stills when given", () => {
    const p = project(ALL);
    const steps = buildGuide(p);
    const html = offlineGuideHtml(p, steps, { [steps[0].id]: "data:image/png;base64,AAAA" });
    expect(html).toContain('src="data:image/png;base64,AAAA"');
  });
});
