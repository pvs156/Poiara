/** What the guide's picture shows on a step. Read from the steps themselves, so it can't say anything the text doesn't. Pure. */
import { replaceableParts } from "@/commission/operations";
import { sceneWires, type GuideStep } from "@/guide/steps";
import type { Slide } from "@/landing/stage/stage";
import type { PartId } from "@/model/ids";

export type GuideLook = {
  /** Cut open. */
  inside: boolean;
  /** In the printer. */
  printing: boolean;
  /** Only the printed pieces. */
  bare: boolean;
  /** Its pieces lie apart. */
  apart: boolean;
  /** The parts that are in by now, and the one in hand. */
  parts: PartId[];
  lit: PartId[];
  /** The wires that are in once the step is done (`part-pin`). */
  strands: string[];
  /** The ones this step puts in, in the order of its text. */
  draw: string[];
  /** The wires that stand out; null when none is in hand. */
  hot: string[] | null;
  hinge: boolean;
  /** It has power by now: its cable is in and its screen lit. */
  power: boolean;
  slides: Slide[];
  nod: boolean;
  view: "side" | "whole" | "back" | "neck" | "apart" | "printer";
};

/** Every wire takes this long to go in (ms). */
const WIRE_MS = 400;
const key = (w: { partId: PartId; partPin: string }) => `${w.partId}-${w.partPin}`;
/** The step that prints the pieces. */
export const isPrint = (step: Pick<GuideStep, "action">): boolean => (step.action as string | undefined) === "print";
/** The step that puts the head on its neck. */
export const isHinge = (step: Pick<GuideStep, "id">): boolean => step.id === "head" || step.id === "fixed-head";

/** `wire`: the one in hand (its place in the step's wires) where the guide shows one thing to do at a time. */
export function guideLook(steps: GuideStep[], index: number, wire?: number): GuideLook {
  const step = steps[index];
  const { scene } = step;
  const { action } = step;
  const soFar = steps.slice(0, index + 1);
  const fitted = [...new Set(soFar.flatMap(replaceableParts))];
  const all = [...new Set(steps.flatMap(replaceableParts))];
  const mine = sceneWires(step).map(key);
  const before = steps.slice(0, index).flatMap((s) => sceneWires(s).map(key));
  const slides = wire === undefined ? scene.anim.flatMap((a): Slide[] => (a.kind === "slide" && Array.isArray(a.from) ? [{ target: a.target, from: a.from, ms: a.ms }] : [])) : [];
  const hinge = isHinge(step) || slides.some((s) => s.target === "pin");
  const printing = isPrint(step);
  const loose = !printing && !!scene.exploded;
  const kit = loose && scene.parts !== "none";
  const closing = slides.some((s) => s.target === "back");
  const closed = printing || closing || action === "test" || action === "wifi";
  const draw = wire === undefined ? mine : mine.slice(wire, wire + 1);
  return {
    inside: !closed && (!loose || kit),
    printing,
    bare: printing || (loose && !kit),
    apart: loose && !kit,
    parts: kit || closed ? all : fitted,
    lit: closed || kit ? [] : (scene.highlight ?? []),
    strands: kit ? [] : [...new Set([...before, ...mine])],
    draw,
    hot: hinge ? [] : draw.length ? draw : null,
    hinge,
    // Today's board has its software before it is wired, so it is switched on at the last check of the wires.
    power: action === "flash" || action === "wifi" || action === "test" || (step.id === "power-check" && soFar.some((s) => s.action === "flash")),
    slides,
    nod: action === "test" && scene.anim.some((a) => a.kind === "rotate"),
    view: printing ? "printer" : loose && !kit ? "apart" : hinge || step.id === "strain-relief" ? "neck" : closing ? "back" : closed ? "whole" : "side",
  };
}

const slid = (look: GuideLook) => Math.max(0, ...look.slides.map((s) => s.ms));
/** The wires that are in, `ms` after the step began. */
export function lookIn(look: GuideLook, ms: number): string[] {
  const done = Math.floor((ms - slid(look)) / WIRE_MS);
  return look.strands.filter((k) => !look.draw.includes(k) || look.draw.indexOf(k) < done);
}
/** How long the step's movement takes (ms). */
export const lookMs = (look: GuideLook): number => slid(look) + look.draw.length * WIRE_MS;
