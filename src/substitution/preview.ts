/** What an approved swap would change, worked out without changing anything, and the patch that makes it. Pure. Owner: stream D2. */
import { getPart } from "@/catalog/parts";
import { SUBSTITUTES, partWord, substituteFor, type SubstituteOption } from "@/catalog/substitutes";
import { invalidateFor } from "@/commission/invalidate";
import { estimateCost } from "@/cost/estimate";
import { PinError, assignPins } from "@/derive/assignPins";
import { budgetIssues } from "@/derive/budgets";
import { growthNote } from "@/derive/design";
import { settingsFor } from "@/firmware/settings";
import { fitScale } from "@/geometry/fit";
import { placeParts } from "@/geometry/placer";
import { screenWindow } from "@/geometry/styles";
import type { Vec3 } from "@/geometry/types";
import { shownDone, stepFingerprint } from "@/guide/progress";
import { buildGuide } from "@/guide/steps";
import { layoutOf } from "@/model/built";
import type { PartId, PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { MAX_SUBSTITUTES, type Substitute } from "@/model/v1/substitutes";
import { applySubstitutes } from "./apply";
import { designMark } from "./mark";
import { affectedPieces } from "./pieces";

export type Change<T> = { before: T; after: T };
export type SubstitutePreview = {
  /** The registry's entry, or null when the part has none (`refusals` then holds the reason). */
  option: SubstituteOption | null;
  /** The design with the swap made. When refused, the design given, untouched. */
  nextDoc: ProjectDoc;
  /** Width, depth and height of the part, in mm. */
  size: Change<Vec3>;
  /** "Body grew 4% to fit …", or null when the body keeps its size. */
  bodyNote: string | null;
  mounting: Change<string>;
  connectorPins: Change<string[]>;
  /** Wires that go to another board pin, or that come or go with the part. */
  pinChanges: ({ pin: string } & Change<string | null>)[];
  /** The screen named in the settings image, when anything in that image changes: the bot then needs a new install. */
  settingsChange: Change<string | null> | null;
  priceDeltaCents: number;
  /** The catalogue has no current figure for the new part, so the "Draws about" line leaves it out. */
  powerUnknown: boolean;
  affectedPieces: PieceName[];
  /** Ticked guide steps that lose their tick. */
  stepsToUntick: { id: string; title: string }[];
  fitIssues: string[];
  /** Why the swap can't be made. Empty: it can. */
  refusals: string[];
};
export type PreviewOptions = { /** Injected in tests. */ invalidate?: typeof invalidateFor; at?: string };

const PLACE: Record<string, string> = {
  "head-front": "Behind the window in the head",
  "front-window": "Behind the window in the front",
  "head-inside": "Inside the head",
  floor: "On the floor of the body",
  "left-wall": "Against the left wall",
  "right-wall": "Against the right wall",
  "back-wall": "Against the back wall",
};
const mm = (v: number) => Math.round(v * 10) / 10;

function mountingOf(doc: ProjectDoc, partId: PartId): string {
  const part = getPart(partId);
  const { styleId, params } = doc.shell;
  const zone = placeParts(styleId, doc.parts, params).zoneOf[partId];
  const place = zone ? PLACE[zone] : "No fixed place in the body";
  const holes = part.mountHoles.length ? ` ${part.mountHoles.length} screw holes.` : "";
  if (part.category !== "display") return `${place}.${holes}`;
  const win = screenWindow(styleId, params, part);
  const side = part.extra?.pinSide;
  const pins = side === undefined ? "Pins at the top." : `Pins on the ${side < 0 ? "left" : "right"}, seen from the front.`;
  return `${place}, held by printed rails. Window ${mm(win.w)} × ${mm(win.h)} mm. ${pins}`;
}

function pinChangesOf(before: ProjectDoc, after: ProjectDoc, from: PartId, to: PartId): SubstitutePreview["pinChanges"] {
  // The new part's pins are compared with the old part's by their printed labels.
  const read = (d: ProjectDoc) => new Map(d.pins.map((x) => [`${x.partId === to ? from : x.partId}:${x.partPin}`, x]));
  const a = read(before), b = read(after);
  return [...new Set([...a.keys(), ...b.keys()])]
    .filter((k) => a.get(k)?.boardPin !== b.get(k)?.boardPin)
    .map((k) => {
      const wire = (a.get(k) ?? b.get(k))!;
      return { pin: `${partWord(wire.partId)} ${wire.partPin}`, before: a.get(k)?.boardPin ?? null, after: b.get(k)?.boardPin ?? null };
    });
}

/** Ticks from before steps were stamped count as done whatever the step says: stamp them as the guide is now, so a changed step shows. */
function withStamps(doc: ProjectDoc): ProjectDoc {
  const stamps = doc.guide.stamps ?? {};
  const missing = buildGuide(doc).filter((s) => doc.guide.completed.includes(s.id) && stamps[s.id] === undefined);
  if (!missing.length) return doc;
  return { ...doc, guide: { ...doc.guide, stamps: { ...stamps, ...Object.fromEntries(missing.map((s) => [s.id, stepFingerprint(s)])) } } };
}

/** What swapping `from` for its approved alternative would do to this design. Never changes `doc`. */
export function previewSubstitute(doc: ProjectDoc, from: PartId, registry: SubstituteOption[] = SUBSTITUTES, opts: PreviewOptions = {}): SubstitutePreview {
  const found = substituteFor(from, registry);
  const option = typeof found === "string" ? null : found;
  const to = option?.to ?? from;
  const uses = (id: PartId) => doc.parts.some((l) => l.partId === id);
  const refuse = (refusals: string[], fitIssues: string[] = []): SubstitutePreview => ({
    option,
    nextDoc: doc,
    size: { before: getPart(from).size, after: getPart(to).size },
    bodyNote: null,
    mounting: { before: mountingOf(doc, from), after: mountingOf(doc, from) },
    connectorPins: { before: getPart(from).pins.map((x) => x.name), after: getPart(to).pins.map((x) => x.name) },
    pinChanges: [],
    settingsChange: null,
    priceDeltaCents: 0,
    powerUnknown: false,
    affectedPieces: [],
    stepsToUntick: [],
    fitIssues,
    refusals,
  });

  if (typeof found === "string") return refuse([found]);
  if (!uses(from)) return refuse([`This design doesn't use the ${partWord(from)}.`]);
  if (uses(to)) return refuse([`This design already has the ${partWord(to)}.`]);
  if (layoutOf(doc) === "legacy") return refuse(["This bot was built with an older body, and its printed pieces only take the parts they were made for. Start a new design to use another part."]);
  const others = (doc.substitutes ?? []).filter((s) => s.from !== from);
  if (others.length >= MAX_SUBSTITUTES) return refuse(["This design already has four swaps, the most it can keep. Switch one back first."]);

  const swap: Substitute = { from, to, at: opts.at ?? "" };
  const parts = applySubstitutes(doc.parts, [swap]);
  const over = budgetIssues(parts);
  if (over.length) return refuse(over);
  let pins: ProjectDoc["pins"];
  try {
    pins = assignPins(parts);
  } catch (e) {
    if (e instanceof PinError) return refuse([e.message]);
    throw e;
  }
  const { styleId, params } = doc.shell;
  const fit = fitScale(styleId, parts, params);
  const fitIssues = fit.issues.map((i) => i.message);
  if (fitIssues.length) return refuse(fitIssues, fitIssues);

  const resized = fit.params !== params;
  const stamped = withStamps(doc);
  const swapped: ProjectDoc = {
    ...stamped,
    parts,
    pins,
    shell: resized ? { styleId, params: fit.params } : doc.shell,
    firmware: { status: "none", files: {} },
    // "Updated to the bigger 2.4-inch screen" is no longer true once the screen is swapped.
    screenUpgradedAt: getPart(from).category === "display" ? undefined : doc.screenUpgradedAt,
    ...(opts.invalidate ?? invalidateFor)(stamped, [from, to]),
  };
  const nextDoc: ProjectDoc = { ...swapped, substitutes: [...others, { ...swap, mark: designMark(swapped), ...(resized ? { resized } : {}) }] };

  const steps = buildGuide(doc);
  const done = shownDone(doc, steps);
  const still = shownDone(nextDoc, buildGuide(nextDoc));
  const image = [settingsFor(doc), settingsFor(nextDoc)];
  const cost = (d: ProjectDoc) => estimateCost({ doc: d, inventory: [], pieceVolumesMm3: null }).fullCents;
  return {
    option,
    nextDoc,
    size: { before: getPart(from).size, after: getPart(to).size },
    bodyNote: resized ? (fit.scale > 1 ? growthNote(fit.scale, fit.grownFor) : "The neck gets a little longer so the head clears the body") : null,
    mounting: { before: mountingOf(doc, from), after: mountingOf(nextDoc, to) },
    connectorPins: { before: getPart(from).pins.map((x) => x.name), after: getPart(to).pins.map((x) => x.name) },
    pinChanges: pinChangesOf(doc, nextDoc, from, to),
    settingsChange: JSON.stringify(image[0]) === JSON.stringify(image[1]) ? null : { before: image[0].display ?? null, after: image[1].display ?? null },
    priceDeltaCents: cost(nextDoc) - cost(doc),
    powerUnknown: !getPart(to).power,
    affectedPieces: affectedPieces(doc, nextDoc),
    stepsToUntick: steps.filter((s) => done.has(s.id) && !still.has(s.id)).map((s) => ({ id: s.id, title: s.title })),
    fitIssues,
    refusals: [],
  };
}

/** The one change that makes the previewed swap. `checkpoint` is the version saved just before it. {} when refused. */
export function substitutePatch(preview: SubstitutePreview, checkpoint: string | null): Partial<ProjectDoc> {
  if (preview.refusals.length) return {};
  const { parts, pins, shell, firmware, substitutes, guide, commission, screenUpgradedAt } = preview.nextDoc;
  const last = substitutes!.length - 1;
  return {
    parts,
    pins,
    shell,
    firmware,
    guide,
    commission,
    screenUpgradedAt,
    substitutes: substitutes!.map((s, i) => (i === last && checkpoint ? { ...s, checkpoint } : s)),
  };
}
