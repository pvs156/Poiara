/** The guide for the current parts: an order hands can follow, pins by their printed names, and a kit list with every tool. */
import { describe, expect, it } from "vitest";
import { placeText, printed, ROWS, socketsFor } from "@/catalog/boardPins";
import { getPart } from "@/catalog/parts";
import { operationsFor, wiredPins } from "@/commission/operations";
import { toolsFor } from "@/commission/tools";
import { kitPlan } from "@/geometry/kit/plan";
import { MEASURE } from "@/geometry/kit/measure";
import { screwsFor } from "@/derive/selectParts";
import { piecesOf } from "@/geometry/styles";
import { buildGuide, wireLine } from "@/guide/steps";
import { offlineGuideHtml } from "@/guide/offlineHtml";
import { STYLE_IDS, type FeatureId, type StyleId } from "@/model/ids";
import { designWith } from "../v1/_kit/docs";

const MIXES: FeatureId[][] = [
  ["clock"],
  ["clock", "face", "reminders", "alarm-sound"],
  ["clock", "face", "reminders", "alarm-sound", "dismiss-button"],
  ["clock", "face", "speech"],
  ["clock", "face", "reminders", "dismiss-button", "speech", "voice"],
];
const CASES = STYLE_IDS.flatMap((s) => MIXES.map((m) => [s, m] as [StyleId, FeatureId[]]));

describe.each(CASES)("%s with %j", (styleId, mix) => {
  const doc = designWith(mix, styleId);
  const steps = buildGuide(doc);
  const ids = steps.map((s) => s.id);
  const text = steps.flatMap((s) => [s.title, ...s.instructions, s.warning ?? "", ...s.needs]).join("\n");

  it("starts with the kit, then the print, and checks everything before the first power", () => {
    expect(ids.slice(0, 3)).toEqual(["kit", "print", "prep"]);
    expect(steps[1].action).toBe("print");
    expect(ids.slice(-4)).toEqual(["power-check", "close", "wifi", "test"]);
    // On its shelf the board lies on its two small buttons, which some computers need for the install.
    expect(ids.indexOf("flash")).toBe(ids.indexOf("board") - 1);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("puts things together in the order the assembly check tries", () => {
    const pieces = Object.fromEntries(piecesOf(doc).map((n) => [n, []]));
    const plan = [...new Set(kitPlan(doc, pieces).steps.map((s) => s.id))].filter((id) => id !== "wires");
    expect(ids.filter((id) => plan.includes(id))).toEqual(plan);
    // The wires after the board is on its plate, before the back is closed.
    for (const id of ids.filter((x) => x.startsWith("wire-"))) {
      expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf("board"));
      expect(ids.indexOf(id)).toBeLessThan(ids.indexOf("power-check"));
    }
  });

  it("the kit step names every part, and every tool any later step asks for", () => {
    const kit = steps[0].needs;
    for (const l of doc.parts) expect(kit).toContain(`${l.qty}× ${getPart(l.partId).name}`);
    for (const s of steps) for (const tool of toolsFor(s)) expect(kit, `${s.id}: ${tool}`).toContain(tool);
    for (const { partId } of doc.parts) if (MEASURE[partId]) expect(steps[0].instructions.join(" ")).toContain(MEASURE[partId].what);
  });

  it("shows every wire once, on a real pin of its own, by its printed name and its place", () => {
    const lines = steps.flatMap((s) => s.instructions).filter((l) => l.includes(" → pin "));
    expect(lines).toHaveLength(doc.pins.length);
    expect(new Set(lines.map((l) => l.split(" → ")[1])).size).toBe(doc.pins.length);
    for (const l of lines) {
      const [, name, side, n] = /pin (\S+) on the board \((right|left) row, (\d+)/.exec(l)!;
      expect(printed(ROWS[side === "right" ? "5V" : "GG"][Number(n) - 1]), l).toBe(name);
    }
    expect(steps.flatMap((s) => wiredPins(doc, s))).toHaveLength(doc.pins.length);
    // Ticking the lines off works with the same words.
    for (const s of steps) for (const w of s.scene.highlightPins ?? []) expect(operationsFor(s).map((o) => o.text)).toContain(wireLine(w));
  });

  it("only the amplifier is ever put on 5V", () => {
    const on5v = doc.pins.filter((p) => p.boardPin === "5V").map((p) => p.partId);
    expect(on5v).toEqual(doc.parts.some((l) => l.partId === "amp-max98357a") ? ["amp-max98357a"] : []);
  });

  it("uses as many screws as the parts list has, but for the two spares", () => {
    const used = steps.filter((s) => s.id !== "prep" && s.id !== "kit").flatMap((s) => s.needs).reduce((n, x) => n + Number(/^(\d+) small screws/.exec(x)?.[1] ?? 0), 0);
    const has = (id: string) => doc.parts.some((l) => l.partId === id);
    expect(used + 2).toBe(screwsFor(styleId, has("button-adafruit-4431"), has("ips-2.4-ili9341")));
  });

  it("speaks of nothing this bot does not have, and promises nothing", () => {
    expect(text).not.toMatch(/—|power hub|servo|cable tie|power adapter|solder-free|easy|tested/i);
    if (styleId === "pod") expect(text).not.toMatch(/\bhead\b|neck/);
    if (!doc.parts.some((l) => l.partId === "button-adafruit-4431")) expect(text).not.toMatch(/\bbutton\b/i);
    if (!mix.includes("speech")) expect(text).not.toMatch(/amplifier|speaker/i);
  });

  it("the printed copy has the same words", () => {
    const html = offlineGuideHtml(doc, steps, {});
    for (const s of steps) expect(html).toContain(s.title);
    expect(html).toContain("USB port, towards you");
  });
});

it("a nodding design's guide is the one without nodding: the neck can't be built yet", () => {
  const plain = MIXES[2];
  const nods = designWith([...plain, "nod"]);
  expect(nods.parts.some((l) => l.partId === "servo-sg90")).toBe(true);
  expect(buildGuide(nods).map((s) => s.id)).toEqual(buildGuide(designWith(plain)).map((s) => s.id));
  expect(buildGuide(nods).slice(1).flatMap((s) => s.instructions).join(" ")).not.toMatch(/servo/i);
});

it("says where a pin is as you see it with the pins up", () => {
  const [v5, g1] = socketsFor(["5V", "GPIO1"]);
  expect(placeText(v5!)).toBe("right row, 2nd from the USB end");
  expect(placeText(g1!)).toBe("left row, 19th from the USB end");
});
