/**
 * A guide step as single operations: one per instruction line, so a phone can show one thing to do at a time. Pure.
 * Reads the step as it is: ids, text and fingerprints never change here, so existing ticks stay valid.
 */
import type { PartId } from "@/model/ids";
import type { PinAssignment, ProjectDoc } from "@/model/project";
import { sceneWires, wireLine, type GuideStep } from "@/guide/steps";

export type Operation = {
  text: string;
  /** For a wire: its position in the step's `sceneWires`, so the 3D view can show that wire alone. */
  wire?: number;
};

export function operationsFor(step: GuideStep): Operation[] {
  const left = sceneWires(step).map((pin, wire) => ({ wire, line: wireLine(pin) }));
  return step.instructions.map((text) => {
    const at = left.findIndex((w) => w.line === text);
    return at < 0 ? { text } : { text, wire: left.splice(at, 1)[0].wire };
  });
}

/** Every wire the step's text tells the builder to connect (the power step also names the USB-C input's two wires). */
export function wiredPins(doc: ProjectDoc, step: GuideStep): PinAssignment[] {
  const lines = new Set(step.instructions);
  const told = sceneWires(step).filter((w) => w.say !== undefined && lines.has(w.say));
  return doc.pins.filter((pin) => lines.has(wireLine(pin)) || told.some((w) => w.partId === pin.partId && w.partPin === pin.partPin));
}

/** The parts a step mounts or wires, which its "I replaced this part" offers. The install, Wi-Fi and Test steps only point at parts. */
export function replaceableParts(step: GuideStep): PartId[] {
  if (step.action) return [];
  return [...new Set([...(step.scene.highlight ?? []), ...sceneWires(step).map((x) => x.partId)])];
}
