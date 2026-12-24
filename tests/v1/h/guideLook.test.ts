/** What the guide's picture shows on each step: the same robot as beside the chat, at the point the builder has reached. */
import { describe, expect, it } from "vitest";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { guideLook, lookIn } from "@/ui/guide/look";
import { designWith as kitWith, olderWith as designWith } from "../_kit/docs";

const doc = designWith(["clock", "face", "nod", "alarm-sound", "dismiss-button"], "rounded-cube");
const steps = buildGuide(doc);
const at = (id: string, wire?: number, list: GuideStep[] = steps) => guideLook(list, list.findIndex((s) => s.id === id), wire);
const SCREEN = "wire-ips-2.4-st7789";

describe("the robot while it is built", () => {
  it("is cut open while parts and wires go in, with only what is in by then", () => {
    const board = at("board");
    expect(board).toMatchObject({ inside: true, bare: false, printing: false, lit: ["esp32s3-devkitc1"], strands: [] });
    expect(board.parts).toEqual(["esp32s3-devkitc1"]);
    expect(board.slides).toEqual([expect.objectContaining({ target: "esp32s3-devkitc1" })]);
    const screen = at(SCREEN);
    expect(screen.parts).toEqual(expect.arrayContaining(["esp32s3-devkitc1", "power-hub", "ips-2.4-st7789"]));
    expect(screen.parts).not.toContain("servo-sg90");
  });
  it("draws this step's wires one after another, over the ones that were in", () => {
    const before = at("power").strands;
    const screen = at(SCREEN);
    expect(screen.draw).toHaveLength(8);
    expect(screen.strands).toEqual([...before, ...screen.draw]);
    expect(screen.hot).toEqual(screen.draw);
    expect(screen.lit).toEqual(["ips-2.4-st7789"]);
  });
  it("on a phone, the wire in hand is the one that stands out", () => {
    const one = at(SCREEN, 2);
    expect(one.draw).toEqual([at(SCREEN).draw[2]]);
    expect(one.hot).toEqual(one.draw);
    expect(one.strands).toEqual(at(SCREEN).strands);
    expect(one.slides).toEqual([]);
  });
  it("shows every part, not wired, for the kit; only the printed pieces, apart, when they are cleaned", () => {
    expect(at("kit")).toMatchObject({ inside: true, strands: [] });
    expect(at("kit").parts).toHaveLength(new Set(steps.flatMap((s) => (Array.isArray(s.scene.parts) ? s.scene.parts : []))).size);
    expect(at("prep")).toMatchObject({ bare: true, apart: true, inside: false });
  });
  it("prints on the print step", () => {
    const print = { ...steps[1], id: "print", action: "print" } as unknown as GuideStep;
    expect(at("print", undefined, [steps[0], print, ...steps.slice(1)])).toMatchObject({ printing: true, bare: true, apart: false });
  });
  it("shows the hinge cut open and close by, with its pin going in", () => {
    const hinge = at("head");
    expect(hinge).toMatchObject({ inside: true, hinge: true, view: "neck" });
    expect(hinge.slides.map((s) => s.target)).toEqual(["head", "pin"]);
  });
  it("closes the back from behind, and ends as one whole robot that nods", () => {
    expect(at("close")).toMatchObject({ inside: false, view: "back" });
    expect(at("close").slides.map((s) => s.target)).toEqual(["back"]);
    expect(at("test")).toMatchObject({ inside: false, nod: true, strands: at("close").strands });
  });
  it("a step ends when its last part and its last wire are in", () => {
    const { slides, draw } = at("power");
    expect(lookIn(at("power"), 0)).toEqual(at("power").strands.filter((k) => !draw.includes(k)));
    expect(lookIn(at("power"), Math.max(...slides.map((s) => s.ms)) + draw.length * 400)).toEqual(at("power").strands);
  });
});

describe("a robot made from today's parts", () => {
  const kit = buildGuide(kitWith(["clock", "face", "alarm-sound", "dismiss-button"], "rounded-cube"));
  const look = (id: string) => at(id, undefined, kit);
  it("prints first, then shows the cleaned pieces apart", () => {
    expect(look("print")).toMatchObject({ printing: true, bare: true, apart: false });
    expect(look("prep")).toMatchObject({ printing: false, bare: true, apart: true });
  });
  it("puts the head on without a hinge, as it has none", () => {
    for (const id of ["head-on", "neck-on"]) {
      expect(look(id)).toMatchObject({ inside: true, hinge: false });
      expect(look(id).slides.map((s) => s.target)).toEqual(["head"]);
    }
  });
  it("is closed again at the end and doesn't nod", () => {
    expect(look("close")).toMatchObject({ inside: false, view: "back" });
    expect(look("test")).toMatchObject({ inside: false, nod: false });
  });
});
