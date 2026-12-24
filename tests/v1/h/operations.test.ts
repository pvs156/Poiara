/** Operations, tools, the wording that names no fixed host, and the ticks that must survive all of it. */
import { describe, it, expect } from "vitest";
import { buildGuide, sceneWires, wireLine, type GuideStep } from "@/guide/steps";
import { stepFingerprint, shownDone, staleSteps, testAnswers } from "@/guide/progress";
import { testsFor } from "@/guide/troubleshoot";
import { kitWirePins } from "@/guide/kitSteps";
import { isKit } from "@/geometry/kit/layout";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { operationsFor, wiredPins } from "@/commission/operations";
import { otherNeeds, toolsFor } from "@/commission/tools";
import type { ProjectDoc } from "@/model/project";
import { designWith as todays, olderWith as designWith, LEGACY_DOC } from "../_kit/docs";

const cube = designWith(["clock", "face", "nod", "reminders", "alarm-sound", "dismiss-button"], "rounded-cube");
const pod = designWith(["clock", "face", "speech", "voice"], "pod");
const noScreen = designWith(["speech"], "pod");
/** Today's parts: the same promises hold for their guide. */
const kitPod = todays(["clock", "face", "reminders", "alarm-sound", "dismiss-button", "speech", "voice"], "pod");
const kitCube = todays(["clock", "face", "reminders", "alarm-sound", "dismiss-button"], "rounded-cube");
const designs = [["a nodding design", cube], ["a Pod", pod]] as const;
const wired = [...designs, ["a design with no screen", noScreen], ["a design from before the power hub", LEGACY_DOC as unknown as ProjectDoc], ["today's Pod", kitPod], ["today's cube", kitCube]] as const;
const step = (steps: GuideStep[], id: string) => steps.find((s) => s.id === id)!;

/** The same designs with the bodies they had when those ticks were saved: before the soft finish and its screen frame. */
const oldBody = (doc: ProjectDoc): ProjectDoc => ({ ...doc, shell: { ...doc.shell, params: { ...doc.shell.params, edgeRadius: undefined } } });

/** Fingerprints of the ticks and answers saved before this stream landed, computed at the foundation commit. */
const BEFORE = {
  cube: {
    steps: { kit: "28286bea", prep: "c17f0fe0", board: "4fdaccac", display: "704508cc", power: "6f42cab6", "wire-ips-2.4-st7789": "d290c63f", "wire-buzzer-passive-12mm": "08ea6a6b", "wire-button-tact-12mm": "66666172", "strain-relief": "d7da89f3", servo: "c6cd81f2", flash: "0a825054", wifi: "5fd3f651", head: "493ba48d", close: "d9a2e64e", test: "9ee92fbe" },
    tests: { time: "b907d930", beep: "0b7867fc", nod: "f2b83f51", reminder: "6ca4a216" },
  },
  pod: {
    steps: { kit: "8ae9a2ce", prep: "d28ca71c", board: "4fdaccac", display: "e92d414b", power: "6f42cab6", "wire-ips-2.4-st7789": "732750ed", "wire-amp-max98357a": "983c4d01", "wire-mic-inmp441": "b7313e62", "wire-button-tact-12mm": "ac82c786", flash: "36f440e1", wifi: "ee30011a", close: "35dc13a2", test: "c49dc1f2" },
    tests: { chime: "60a121f2", time: "b907d930", beep: "8f96da64", reminder: "9ee555ea", voice: "d9d6eed6" },
  },
};

describe("operationsFor", () => {
  it.each(wired)("%s: one operation per instruction line, in order, with the text untouched", (_n, doc) => {
    for (const s of buildGuide(doc)) expect(operationsFor(s).map((o) => o.text), s.id).toEqual(s.instructions);
  });
  it.each(wired)("%s: the 3D view has every wire the step's text names, in the order it names them", (_n, doc) => {
    for (const s of buildGuide(doc)) {
      const lines = new Set((isKit(doc.parts) ? kitWirePins(doc) : doc.pins).map(wireLine));
      expect(sceneWires(s).map(wireLine), s.id).toEqual(s.instructions.filter((l) => lines.has(l)));
    }
  });
  it.each(wired)("%s: each wire in the 3D view belongs to exactly one operation, and that operation names it", (_n, doc) => {
    for (const s of buildGuide(doc)) {
      const pins = sceneWires(s);
      const ops = operationsFor(s).filter((o) => o.wire !== undefined);
      expect(ops.map((o) => o.wire), s.id).toEqual(pins.map((_, i) => i));
      for (const o of ops) expect(o.text).toBe(wireLine(pins[o.wire!]));
    }
  });
  it("two wires with the same words are two operations", () => {
    const s = step(buildGuide(cube), "wire-button-tact-12mm");
    const pin = s.scene.highlightPins![0];
    const twice = { ...s, instructions: [wireLine(pin), wireLine(pin)], scene: { ...s.scene, highlightPins: [pin, pin] } };
    expect(operationsFor(twice).map((o) => o.wire)).toEqual([0, 1]);
  });
  it("wiredPins gives every wire a step's text names, the USB-C input's two included", () => {
    const steps = buildGuide(cube);
    expect(wiredPins(cube, step(steps, "wire-ips-2.4-st7789"))).toHaveLength(8);
    expect(new Set(wiredPins(cube, step(steps, "power")).map((p) => p.partId))).toEqual(new Set(["power-hub", "usbc-power-in"]));
    expect(wiredPins(cube, step(steps, "close"))).toEqual([]);
  });
});

describe("existing ticks and answers stay valid", () => {
  it.each([["cube", oldBody(cube)], ["pod", oldBody(pod)]] as const)("%s: every step ticked before this stream is still done, and none is marked changed", (key, doc) => {
    const steps = buildGuide(doc);
    const stamps = BEFORE[key].steps;
    expect(steps.map((s) => s.id).sort()).toEqual(Object.keys(stamps).sort());
    const p = { ...doc, guide: { completed: Object.keys(stamps), current: 0, stamps } };
    expect([...shownDone(p, steps)].sort()).toEqual(Object.keys(stamps).sort());
    expect(staleSteps(p, steps).size).toBe(0);
  });
  /** Reworded since: each keeps its old words in `was`, so the fingerprint of those words must still be the saved one. */
  const REWORDED = { cube: ["wifi", "power", "wire-buzzer-passive-12mm"], pod: ["kit", "wifi", "power", "wire-amp-max98357a"] };
  it.each([["cube", oldBody(cube)], ["pod", oldBody(pod)]] as const)("%s: only the listed steps were reworded, and each keeps its old words; reading a step's operations changes no fingerprint", (key, doc) => {
    for (const s of buildGuide(doc)) {
      const before = stepFingerprint(s);
      operationsFor(s);
      toolsFor(s);
      expect(stepFingerprint(s)).toBe(before);
      expect(!!s.was, s.id).toBe(REWORDED[key].includes(s.id));
      expect((s.was ? [s.was].flat() : [{}]).map((was) => stepFingerprint({ ...s, ...was })), s.id).toContain((BEFORE[key].steps as Record<string, string>)[s.id]);
    }
  });
  it.each([["cube", oldBody(cube)], ["pod", oldBody(pod)]] as const)("%s: every answer given before this stream still counts", (key, doc) => {
    const tests = testsFor(doc);
    const saved = Object.fromEntries(Object.entries(BEFORE[key].tests).map(([id, fp]) => [id, { answer: "no" as const, fp }]));
    expect(testAnswers({ ...doc, guide: { ...doc.guide, tests: saved } }, tests)).toEqual(Object.fromEntries(Object.keys(saved).map((id) => [id, "no"])));
  });
  it("an old stamp from another design's wording is still a changed step", () => {
    const p = { ...cube, guide: { completed: ["wifi"], current: 0, stamps: { wifi: "00000000" } } };
    expect([...staleSteps(p, buildGuide(p))]).toEqual(["wifi"]);
  });
});

describe("the screen frame", () => {
  it.each(designs)("%s: is pressed in while the pieces are prepared, only when the design has one", (_n, doc) => {
    const says = (d: ProjectDoc) => step(buildGuide(d), "prep").instructions.some((l) => l.startsWith("Press the screen frame"));
    expect(says(doc)).toBe(true);
    expect(says(oldBody(doc))).toBe(false);
  });
});

describe("toolsFor", () => {
  it("lists the tools a step's needs name, and only those", () => {
    const steps = buildGuide(cube);
    expect(toolsFor(step(steps, "kit"))).toEqual(["Small Phillips screwdriver", "A USB-C cable that carries data (not charge-only)", "A computer with Chrome or Edge"]);
    expect(toolsFor(step(steps, "prep"))).toEqual(["Flush cutters or pliers", "Fine sandpaper (optional)", "Hot glue"]);
    expect(toolsFor(step(steps, "power"))).toEqual(["Small screwdriver", "Hot glue or double-sided tape", "Wire stripper"]);
    expect(toolsFor(step(steps, "flash"))).toEqual(["USB-C data cable", "Chrome or Edge"]);
    expect(toolsFor(step(steps, "wifi"))).toEqual(["Your phone"]);
    expect(toolsFor(step(steps, "close"))).toEqual(["Screwdriver"]);
    expect(toolsFor(step(steps, "board"))).toEqual([]);
  });
  it.each(wired)("%s: tools and the rest together are the step's needs, nothing lost or repeated", (_n, doc) => {
    for (const s of buildGuide(doc)) {
      expect([...toolsFor(s), ...otherNeeds(s)].sort(), s.id).toEqual([...s.needs].sort());
      for (const t of toolsFor(s)) expect(t).not.toMatch(/^\d+× /);
    }
  });
});

describe("wiring steps have something to replay", () => {
  it.each(wired)("%s: one draw-on animation per wire the text names, one after the other", (_n, doc) => {
    for (const s of buildGuide(doc)) {
      const pins = wiredPins(doc, s);
      const wires = s.scene.anim.filter((a) => a.kind === "wire");
      expect(wires.map((a) => a.wire), s.id).toEqual(pins.map((_, i) => i));
      const starts = wires.map((a) => a.from as number);
      expect([...starts].sort((a, b) => a - b)).toEqual(starts);
      expect(new Set(starts).size).toBe(starts.length);
    }
  });
});

/** The setup network's own address is the same on every bot: the one address the guide may name. */
const SETUP = /192\.168\.4\.1/g;
describe("no fixed host", () => {
  it.each(wired.filter(([n]) => !n.includes("before")))("%s: the guide, its fixes and the offline copy name no address", (_n, doc) => {
    const steps = buildGuide(doc);
    const text = [...steps.flatMap((s) => [...s.instructions, ...s.needs, s.warning ?? ""]), ...testsFor(doc, steps).flatMap((t) => [t.question, ...t.onNo])].join("\n").replace(SETUP, "");
    expect(text).not.toMatch(/https?:\/\/|\.local\b|\d+\.\d+\.\d+\.\d+/);
    const html = offlineGuideHtml(doc, steps, {}).replace(/href="[^"]*"|xmlns="[^"]*"/g, "").replace(SETUP, "");
    expect(html).not.toMatch(/https?:\/\/|\.local\b|\d+\.\d+\.\d+\.\d+/);
    expect(text).toMatch(/Wi-Fi network (whose name|that) starts with Poiara-Setup/);
  });
  it("says where the address is: on the screen, or in the log of a bot without one", () => {
    const reminder = (d: typeof cube) => testsFor(d).find((t) => t.id === "reminder")!.question;
    expect(reminder(cube)).toContain("the address on the bot's screen");
    const wifi = (d: typeof cube) => step(buildGuide(d), "wifi").instructions.join(" ");
    expect(wifi(cube)).toContain("Its screen says Connected and shows its address");
    expect(noScreen.parts.some((l) => /oled|ips/.test(l.partId))).toBe(false);
    expect(wifi(noScreen)).not.toMatch(/screen/);
    expect(wifi(noScreen)).toContain("prints Connected and its address in its log");
  });
});

describe("the offline guide", () => {
  it.each(wired)("%s: one operation per line, and a wiring drawing for every wire step, with no stills", (_n, doc) => {
    const steps = buildGuide(doc);
    const html = offlineGuideHtml(doc, steps, {});
    const sections = html.split("<section>").slice(1);
    expect(sections).toHaveLength(steps.length);
    steps.forEach((s, i) => {
      expect((sections[i].match(/<li class="op">/g) ?? []).length, s.id).toBe(operationsFor(s).length);
      const pins = wiredPins(doc, s);
      expect((sections[i].match(/class="wire"/g) ?? []).length, s.id).toBe(pins.length);
      expect(sections[i].includes("<svg"), s.id).toBe(pins.length > 0);
    });
    expect(html).not.toContain("<img");
  });
  it("a still does not replace the wiring drawing", () => {
    const steps = buildGuide(cube);
    const html = offlineGuideHtml(cube, steps, { "wire-ips-2.4-st7789": "data:image/png;base64,AAAA" });
    const section = html.split("<section>").find((x) => x.includes("Wire the screen"))!;
    expect(section).toContain("data:image/png;base64,AAAA");
    expect(section).toContain("<svg");
  });
});
