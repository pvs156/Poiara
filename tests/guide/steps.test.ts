import { describe, it, expect } from "vitest";
import { buildGuide } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { newProject, type ProjectDoc } from "@/model/project";
import { olderParts as selectParts } from "../v1/_kit/docs";
import { assignPins, wiringSvg } from "@/derive/assignPins";
import { drawLine, ADAPTER_LINE, bomRows } from "@/derive/selectParts";
import { powerBudget } from "@/derive/budgets";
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

describe("power", () => {
  const p = project(ALL);
  it("the parts list says what the bot draws and names the adapter", () => {
    const b = powerBudget(p.parts);
    expect(drawLine(p.parts)).toBe(`Draws about ${b.typicalMa} mA, up to ${b.peakMa} mA`);
    expect(bomRows(p.parts, "US").map((r) => r.name)).toContain("USB-C power adapter, 5V 3A — you may already have one");
    expect(ADAPTER_LINE).toBe("USB-C power adapter, 5V 3A — you may already have one");
  });
  it("has a power step after the display and before the first wire step", () => {
    const ids = buildGuide(p).map((s) => s.id);
    const power = ids.indexOf("power");
    expect(power).toBeGreaterThan(ids.indexOf("board"));
    expect(power).toBeLessThan(ids.findIndex((i) => i.startsWith("wire-")));
    expect(power).toBeLessThan(ids.indexOf("flash"));
  });
  it("the power step mounts the hub, joins it to the board and strips the USB-C wires", () => {
    const step = buildGuide(p).find((s) => s.id === "power")!;
    const text = step.instructions.join("\n");
    expect(text).toContain("the power hub (the Power distribution board in your kit)");
    expect(text).toContain("a 5V pin on the power hub → board 5V");
    expect(text).toContain("a 3V3 pin on the power hub → board 3V3");
    expect(text).toContain("a GND pin on the power hub → board GND");
    expect(text).toContain("USB-C power input 5V terminal → the power hub's 5V screw terminal");
    expect(text).toContain("USB-C power input GND terminal → the power hub's GND screw terminal");
    expect(step.warning).toContain("not a laptop port");
    expect(text).toMatch(/cut one end off a jumper wire.*strip about 6 mm/i);
    expect(step.scene.parts).toEqual(expect.arrayContaining(["power-hub", "usbc-power-in"]));
  });
  it("the power step says how to hold the hub and the USB-C power input in place", () => {
    const step = buildGuide(p).find((s) => s.id === "power")!;
    const text = step.instructions.join("\n");
    expect(text).toContain("Hold the power hub to the floor with a dab of hot glue or a square of double-sided tape.");
    expect(text).toContain("Hold the USB-C power input against its back-wall opening with a dab of hot glue or a square of double-sided tape.");
    expect(step.needs).toContain("Hot glue or double-sided tape");
  });
  it("every wire step sends power and ground to the hub, never to a board pin", () => {
    for (const s of buildGuide(p).filter((s) => s.id.startsWith("wire-"))) {
      const lines = s.instructions.filter((x) => x.includes("→"));
      const partId = s.id.slice(5);
      if (p.pins.some((x) => x.partId === partId && /^HUB-(5V|3V3)$/.test(x.boardPin))) expect(lines.some((x) => /→ a (3V3|5V) pin on the power hub/.test(x))).toBe(true);
      expect(lines.some((x) => x.includes("→ a GND pin on the power hub"))).toBe(true);
      expect(lines.join(" ")).not.toMatch(/HUB-|board (5V|3V3|GND)\b/);
    }
  });
  it("no builder-facing guide or wire line names an internal pin", () => {
    for (const s of buildGuide(p)) for (const x of [...s.instructions, s.warning ?? "", ...s.needs]) expect(x).not.toMatch(/_OUT|_IN\b|HUB-/);
  });
  it("the install step says to unplug the adapter, and the fix lists say the board's cable", () => {
    expect(buildGuide(p).find((s) => s.id === "flash")!.instructions).toContain("If the power adapter is plugged in, unplug it first.");
    const face = testsFor(project(["face"])).find((t) => t.id === "face")!;
    expect(face.onNo.join(" ")).toContain("unplug and replug the board's USB cable");
  });
  it("a design without the hub keeps its old wiring text and has no power step", () => {
    const legacy = project(ALL);
    legacy.parts = legacy.parts.filter((l) => !["power-hub", "usbc-power-in", "adapter-usbc-5v3a"].includes(l.partId));
    legacy.pins = legacy.pins.filter((x) => !["power-hub", "usbc-power-in"].includes(x.partId)).map((x) => ({ ...x, boardPin: x.boardPin === "HUB-5V" ? "5V" : x.boardPin === "HUB-3V3" ? "3V3" : x.boardPin === "HUB-GND" ? "GND" : x.boardPin }));
    const steps = buildGuide(legacy);
    expect(steps.some((s) => s.id === "power")).toBe(false);
    expect(steps.find((s) => s.id === "wire-ips-2.4-st7789")!.instructions.join(" ")).toContain("→ board 3V3");
    const legacySpeech = project(["speech"]);
    legacySpeech.parts = legacySpeech.parts.filter((l) => !["power-hub", "usbc-power-in"].includes(l.partId));
    legacySpeech.pins = legacySpeech.pins.filter((x) => !["power-hub", "usbc-power-in"].includes(x.partId));
    expect(testsFor(legacySpeech).find((t) => t.id === "chime")!.onNo[0]).toContain("VIN to 5V, GND to GND");
  });
  it("troubleshooting covers restarts and says where the amplifier's power goes", () => {
    const tests = testsFor(project([...ALL, "speech"]));
    const all = tests.flatMap((t) => t.onNo);
    expect(all).toContain("The bot restarts when it nods or speaks: use the 5V 3A adapter, not a laptop port.");
    expect(all.join(" ")).not.toContain("VIN to 5V");
    expect(tests.find((t) => t.id === "chime")!.onNo[0]).toContain("VIN to the power hub's 5V pins");
  });
  it("the wiring diagram draws the hub and puts one wire on each board power pin", () => {
    const svg = wiringSvg(p.parts, p.pins);
    expect(svg).toContain('class="hub"');
    expect(svg).toContain("Power hub");
    expect(svg).not.toContain(">HUB-");
    for (const pin of ["5V", "3V3", "GND"]) expect((svg.match(new RegExp(`data-board="${pin}"`, "g")) ?? []).length).toBe(1);
    expect((svg.match(/class="wire"/g) ?? []).length).toBe(p.pins.length);
  });
});

describe("the install step says what leaves the bot", () => {
  const LINE = "This bot uses Poiara's server for speech. Without Wi-Fi it still shows reminders and chimes.";
  const flash = (f: FeatureId[]) => buildGuide(project(f)).find((s) => s.id === "flash")!;
  it("has the line with speech or voice, and not otherwise", () => {
    expect(flash(["clock", "reminders", "speech"]).instructions).toContain(LINE);
    expect(flash(["voice"]).instructions).toContain(LINE);
    expect(flash(["clock", "face"]).instructions).not.toContain(LINE);
  });
});
