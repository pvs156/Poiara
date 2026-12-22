/**
 * A guide step as single operations: one per instruction line, so a phone can show one thing to do at a time. Pure.
 * Reads the step as it is: ids, text and fingerprints never change here, so existing ticks stay valid.
 */
import type { PinAssignment, ProjectDoc } from "@/model/project";
import { wireLine, type GuideStep } from "@/guide/steps";

export type Operation = {
  text: string;
  /** For a wire: its position in the step's `scene.highlightPins`, so the 3D view can show that wire alone. */
  wire?: number;
};

export function operationsFor(step: GuideStep): Operation[] {
  const left = (step.scene.highlightPins ?? []).map((pin, wire) => ({ wire, line: wireLine(pin) }));
  return step.instructions.map((text) => {
    const at = left.findIndex((w) => w.line === text);
    return at < 0 ? { text } : { text, wire: left.splice(at, 1)[0].wire };
  });
}

/** Every wire the step's text tells the builder to connect (the power step also names the USB-C input's two wires). */
export function wiredPins(doc: ProjectDoc, step: GuideStep): PinAssignment[] {
  const lines = new Set(step.instructions);
  return doc.pins.filter((pin) => lines.has(wireLine(pin)));
}
