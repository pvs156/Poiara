import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { newProject, type ProjectDoc } from "@/model/project";
import { selectParts } from "@/derive/selectParts";
import { assignPins } from "@/derive/assignPins";
import type { FeatureId, StyleId } from "@/model/ids";
import { withDependencies } from "@/ai/mapPrompt";

function project(features: FeatureId[], styleId: StyleId = "rounded-cube"): ProjectDoc {
  const p = newProject("desk bot");
  const all = withDependencies(features);
  p.features = all.map((id) => ({ id, enabled: true }));
  p.shell = { ...p.shell, styleId };
  p.parts = selectParts(all, styleId);
  p.pins = assignPins(p.parts);
  return p;
}
const podProject = (features: FeatureId[]) => project(features, "pod");
const ALL: FeatureId[] = ["clock", "reminders", "face", "alarm-sound", "dismiss-button", "nod"];

describe("the Pod and the voice parts", () => {
  it("the pod has its own steps: no neck or servo, screen before the back plate", () => {
    const steps = buildGuide(podProject(["clock", "face"]));
    const ids = steps.map((s) => s.id);
    expect(ids).not.toContain("servo");
    expect(ids).not.toContain("head");
    expect(ids).not.toContain("strain-relief");
    expect(ids.indexOf("display")).toBeGreaterThan(-1);
    expect(ids.indexOf("display")).toBeLessThan(ids.indexOf("close"));
    const display = steps.find((s) => s.id === "display")!;
    expect(display.scene.parts).toEqual(["ips-2.4-st7789"]);
    expect(display.scene.pieces).toEqual(["body"]);
    const wire = steps.find((s) => s.id === "wire-ips-2.4-st7789")!;
    expect(wire.instructions.join(" ")).not.toContain("neck");
  });
  it("the speaker and microphone steps say where they go", () => {
    const steps = buildGuide(podProject(["speech", "voice"]));
    const spk = steps.find((s) => s.id === "wire-amp-max98357a")!;
    expect(spk.instructions).toContain("Screw the speaker's two wires into the amplifier's + and − terminals.");
    expect(spk.instructions).toContain("Press the speaker into the round grille on the right side, cone facing out. A dab of hot glue holds it.");
    expect(spk.warning).toBe("VIN goes to 5V; the speaker sounds weak on 3V3.");
    expect(steps.find((s) => s.id === "wire-mic-inmp441")!.instructions).toContain("Fit the microphone behind the small hole on the right side, its sound hole facing the hole. L/R goes to GND.");
  });
  it("a cube with voice wires the speaker and microphone and has no buzzer step", () => {
    const titles = buildGuide(project(["clock", "face", "nod", "voice"])).map((s) => s.title);
    expect(titles).toEqual(expect.arrayContaining(["Wire the speaker", "Wire the microphone"]));
    expect(titles).not.toContain("Wire the buzzer");
  });
  it("voice adds the ask-the-time check, speech the start-up chime", () => {
    const tests = testsFor(project(["voice"]));
    expect(tests.map((t) => t.question)).toContain("Hold the button and ask “What time is it?”. Did it answer?");
    expect(tests.map((t) => t.question)).toContain("Did it play a chime when it started?");
    const voice = tests.find((t) => t.question.startsWith("Hold the button"))!;
    expect(voice.onNo).toEqual(expect.arrayContaining(["Check the bot is on Wi-Fi.", "Install again while you're online, so the bot gets its voice key."]));
  });
});

describe("buildGuide", () => {
  it("has the 12 spec sections in order for the desk bot", () => {
    const steps = buildGuide(project(ALL, "rounded-cube"));
    const sections = steps.map((s) => s.section);
    expect([...sections]).toEqual([...sections].sort((a, b) => a - b));
    expect([...new Set(sections)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
  it("a Classic mounts the 2.4-inch screen in the head, seen from the front", () => {
    const display = buildGuide(project(ALL, "rounded-cube")).find((s) => s.id === "display")!;
    expect(display.scene.parts).toEqual(["ips-2.4-st7789"]);
    expect(display.scene.pieces).toEqual(["head"]);
    expect(display.scene.camera).toBe("front");
  });
  it("the screen's wire step carries the pin-order warning and the 3V3 rule", () => {
    const wire = buildGuide(project(ALL, "rounded-cube")).find((s) => s.id === "wire-ips-2.4-st7789")!;
    expect(wire.instructions).toContain("Screens from different sellers put these pins in a different order. Match the printed labels, not the positions. BL, BLK and LED all mean the backlight.");
    expect(wire.warning).toContain("VCC goes to 3V3.");
    expect(wire.instructions.join(" ")).toContain("round channel in the neck");
    expect(wire.scene.highlightPins).toHaveLength(8);
  });
  it("a Classic gets a strain-relief step after the neck wiring; a Pod does not", () => {
    const steps = buildGuide(project(ALL, "rounded-cube"));
    const i = steps.findIndex((s) => s.id === "strain-relief");
    expect(i).toBeGreaterThan(steps.findIndex((s) => s.id === "wire-ips-2.4-st7789"));
    expect(i).toBeLessThan(steps.findIndex((s) => s.id === "flash"));
    const text = steps[i].instructions.join(" ");
    expect(text).toContain("Tie the wire bundle with a cable tie on each side of the neck, leaving a little slack so nodding never pulls the wires tight.");
    expect(buildGuide(podProject(ALL)).some((s) => s.id === "strain-relief")).toBe(false);
  });
  it("old designs with the 1.69-inch screen or the OLED still get their guides", () => {
    for (const id of ["ips-1.69-st7789", "oled-1.3-sh1106"] as const) {
      const p = project(["clock", "face", "nod"], "rounded-cube");
      p.parts = p.parts.map((x) => (x.partId === "ips-2.4-st7789" ? { ...x, partId: id } : x));
      p.pins = assignPins(p.parts);
      const steps = buildGuide(p);
      expect(steps.find((s) => s.id === "display")!.scene.parts).toEqual([id]);
      expect(steps.some((s) => s.id === `wire-${id}`)).toBe(true);
    }
  });
  it("highlights exactly each part's wires on its wiring step", () => {
    const p = project(ALL);
    for (const s of buildGuide(p).filter((s) => s.scene.highlightPins?.length)) {
      const part = s.scene.highlightPins![0].partId;
      expect(s.scene.highlightPins).toEqual(p.pins.filter((x) => x.partId === part));
    }
  });
  it("warns about 5V on the servo", () => {
    const steps = buildGuide(project(ALL));
    expect(steps.find((s) => s.id === "servo")!.instructions.join(" ")).toMatch(/5V/);
  });
  it("warns about 3V3 on the display", () => {
    const steps = buildGuide(project(ALL, "rounded-cube"));
    expect(steps.find((s) => s.id === "wire-ips-2.4-st7789")!.warning).toMatch(/3V3/);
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
  it("the blank-screen line names the 2.4-inch screen's clock and data pins, and there is a backlight line", () => {
    const time = testsFor(project(ALL, "rounded-cube")).find((t) => t.id === "time")!;
    const blank = time.onNo.find((l) => l.startsWith("Blank screen"))!;
    expect(blank).toContain("GPIO12");
    expect(blank).toContain("GPIO11");
    expect(time.onNo).toContain("Screen stays dark but the bot is running: some screens can't take the backlight from a pin. Move the BLK wire to 3V3.");
  });
  it("the face-only check names the colour screen's 8 wires, and the OLED's 4", () => {
    const face = testsFor(project(["face"], "rounded-cube")).find((t) => t.id === "face")!;
    expect(face.onNo[0]).toContain("8 wires");
    for (const pin of ["VCC", "GND", "SCL", "SDA", "RES", "DC", "CS", "BLK"]) expect(face.onNo[0]).toContain(pin);
    const p = project(["face"], "rounded-cube");
    p.parts = p.parts.map((x) => (x.partId === "ips-2.4-st7789" ? { ...x, partId: "oled-1.3-sh1106" as const } : x));
    expect(testsFor(p).find((t) => t.id === "face")!.onNo[0]).toContain("4 wires");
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

describe("final review fixes", () => {
  const mount = (p: ProjectDoc) => buildGuide(p).find((s) => s.id === "display")!.instructions.join(" ");
  it("the 2.4-inch screen's pins go on the left as seen from the front, on every body", () => {
    for (const styleId of ["rounded-cube", "retro-tv", "pod"] as const) {
      const text = mount(project(["clock", "face"], styleId));
      expect(text, styleId).toContain("pins on the left as seen from the front of the bot");
      expect(text, styleId).not.toContain("pins at the top");
    }
  });
  it("the 1.69-inch screen and the OLED keep their wording", () => {
    for (const id of ["ips-1.69-st7789", "oled-1.3-sh1106"] as const) {
      const p = project(["clock", "face", "nod"], "rounded-cube");
      p.parts = p.parts.map((x) => (x.partId === "ips-2.4-st7789" ? { ...x, partId: id } : x));
      p.pins = assignPins(p.parts);
      expect(mount(p), id).toContain("glass facing the window, pins at the top.");
    }
  });
  it("the kit lists the cable ties on a nodding body, not on the Pod", () => {
    expect(buildGuide(project(ALL)).find((s) => s.id === "kit")!.needs).toContain("2 small cable ties");
    expect(buildGuide(podProject(["clock", "face"])).find((s) => s.id === "kit")!.needs.join(" ")).not.toContain("cable tie");
  });
});
