/** Stream F's feasibility checks. Every id starts with "f.". Owner: stream F. */
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { partSpec } from "@/catalog/partSpecs";
import { budgetState, type PriceFn } from "@/check/budget";
import { isMeasured, measurableParts, sizeText } from "@/check/measure";
import { rebuildWiring, wiringProblems } from "@/check/wiring";
import { estimateCost, formatUsd } from "@/cost/estimate";
import { hasHub } from "@/derive/assignPins";
import { hubPorts, pinBudget, powerBudget } from "@/derive/budgets";
import { checkNodSweep, NOD_RANGE } from "@/geometry/checks";
import { STYLES } from "@/geometry/styles";
import { matchInventory } from "@/inventory/match";
import { FEATURE_IDS, type FeatureId, type PartId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { Check, CheckContext, CheckFix, CheckProvider } from "../types";

const DATASHEET = "from datasheet figures";
const GO_BOT: CheckFix = { label: "Go to Bot", tab: "bot" };
const GO_PARTS: CheckFix = { label: "Go to Parts", tab: "parts" };

const listOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
/** "the X and the Y", or a count when there are too many to read. */
const partList = (ids: PartId[]) => (ids.length > 3 ? `${ids.length} of the parts` : listOf(ids.map((id) => `the ${getPart(id).name}`)));
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const trimStop = (s: string) => s.replace(/\.$/, "");
const enabledOf = (doc: ProjectDoc): FeatureId[] => FEATURE_IDS.filter((id) => doc.features.some((f) => f.id === id && f.enabled));

function requirements({ doc }: CheckContext): Check[] {
  return enabledOf(doc).map((id) => ({ id: `f.requirement.${id}`, group: "requirements", label: FEATURES[id].name, status: "pass", detail: "Poiara supports this, and it is part of this design." }));
}

function unsupported({ doc }: CheckContext): Check[] {
  return doc.unsupported.map((text, n) => ({ id: `f.unsupported.${n}`, group: "requirements", label: text.replace(/\s+/g, " ").trim() || "A request", status: "fail", detail: "Not supported; it is left out." }));
}

function availability({ doc, inventory }: CheckContext): Check[] {
  const toBuy = matchInventory(doc.parts, inventory).filter((m) => m.toBuy > 0).length;
  const what = toBuy ? `the ${toBuy} ${toBuy === 1 ? "part" : "parts"} you still need` : "these parts";
  return [{ id: "f.availability", group: "parts", label: "Store stock", status: "unknown", detail: `Poiara can't see store stock for ${what}: open the store links to confirm.`, fix: GO_PARTS }];
}

function power({ doc }: CheckContext): Check[] {
  const b = powerBudget(doc.parts);
  const peak = Math.ceil(b.peakMa);
  return [
    {
      id: "f.power",
      group: "power",
      label: "Power supply",
      blocks: true,
      ...(b.ok
        ? { status: "pass", detail: `Draws up to ${peak} mA, within the ${b.budgetMa} mA to plan for from a 5V 3A adapter, ${DATASHEET}.` }
        : { status: "fail", detail: `This draws more than a 3A adapter can give: up to ${peak} mA, over the limit of ${b.budgetMa} mA, ${DATASHEET}.`, fix: GO_BOT }),
    },
  ];
}

function hubConnections({ doc }: CheckContext): Check[] {
  const base = { id: "f.hub", group: "power", label: "Power hub connections", blocks: true } as const;
  if (!hasHub(doc.parts)) return [{ ...base, status: "pass", detail: "This design has no power hub: its parts take power from the board's own pins." }];
  const { needed, has, short } = hubPorts(doc.parts);
  if (!short.length) return [{ ...base, status: "pass", detail: `The power hub has a connection for every power and ground wire, ${DATASHEET}.` }];
  return [{ ...base, status: "fail", detail: `This needs more power connections than the power hub has: ${listOf(short.map((r) => `${needed[r]} on ${r}, which has ${has[r]}`))}, ${DATASHEET}.`, fix: GO_BOT }];
}

function boardPins({ doc }: CheckContext): Check[] {
  const { needed, free, short } = pinBudget(doc.parts);
  return [
    {
      id: "f.pins",
      group: "wiring",
      label: "Board pins",
      blocks: true,
      ...(short
        ? { status: "fail", detail: `This needs ${short} more ${short === 1 ? "pin" : "pins"} than the board has free, ${DATASHEET}.`, fix: GO_BOT }
        : { status: "pass", detail: `Uses ${needed} of the board's ${free} free signal pins, ${DATASHEET}.` }),
    },
  ];
}

function pinAssignment({ pinError }: CheckContext): Check[] {
  return [
    {
      id: "f.pin-assignment",
      group: "wiring",
      label: "A pin for every part",
      ...(pinError ? { status: "fail", detail: pinError, fix: GO_BOT } : { status: "pass", detail: "Every signal wire can have a board pin of its own." }),
    },
  ];
}

function wiring({ doc, pinError }: CheckContext): Check[] {
  const base = { id: "f.wiring", group: "wiring", label: "Wiring table", blocks: true } as const;
  const problems = wiringProblems(doc);
  if (!problems.length) return [{ ...base, status: "pass", detail: "Every pin in the wiring table has one wire, and power and ground go to the right place; the real wires are yours to check." }];
  const more = problems.length - 1;
  return [
    {
      ...base,
      status: "fail",
      detail: `${trimStop(problems[0].text)}${more ? ` (and ${more} more)` : ""}.`,
      // With too few pins there is no whole table to make: a feature has to go first.
      fix: pinError ? GO_BOT : { label: "Rebuild wiring", patch: (d) => ({ pins: rebuildWiring(d.parts) }) },
    },
  ];
}

function fit({ fitIssues }: CheckContext): Check[] {
  const more = fitIssues.length - 1;
  return [
    {
      id: "f.fit",
      group: "fit",
      label: "Parts fit the body",
      ...(fitIssues.length
        ? { status: "fail", detail: `${trimStop(fitIssues[0])}${more ? ` (and ${more} more)` : ""}.`, fix: GO_BOT }
        : { status: "pass", detail: `Every part has room inside the body, ${DATASHEET}.` }),
    },
  ];
}

function motion({ doc }: CheckContext): Check[] {
  if (!doc.parts.some((l) => l.partId === "servo-sg90")) return [];
  const base = { id: "f.motion", group: "motion", label: "Head movement" } as const;
  const { styleId, params } = doc.shell;
  if (!STYLES[styleId].nods) return [{ ...base, status: "unknown", detail: `The ${STYLES[styleId].name} body has no nodding head, so Poiara can't say what this servo would move.`, fix: GO_BOT }];
  const [issue] = checkNodSweep(styleId, params);
  if (issue) return [{ ...base, status: "fail", detail: `${trimStop(issue.message)}, ${DATASHEET}.`, fix: GO_BOT }];
  return [{ ...base, status: "pass", detail: `The head clears the body from ${NOD_RANGE.min}° to ${NOD_RANGE.max}°, ${DATASHEET}.` }];
}

export function budgetCheck({ doc, inventory, pieces }: CheckContext, price: PriceFn = estimateCost): Check {
  const base = { id: "f.budget", group: "budget", label: "Budget" } as const;
  const state = budgetState({ doc, inventory, pieceVolumesMm3: pieces ? pieces.map((p) => p.volume) : null }, price);
  if (state.kind === "none") return { ...base, status: "unknown", detail: "You haven't set a budget, so there is nothing to compare the estimate with." };
  const { estimate, budgetCents } = state;
  const cost = `${formatUsd(estimate.remainingCents)} (${estimate.basis})`;
  const left = estimate.unknown.length ? `, not counting ${listOf(estimate.unknown)}` : "";
  if (state.kind === "over") return { ...base, status: "fail", detail: `What you still need costs about ${cost}, ${formatUsd(estimate.remainingCents - budgetCents)} over your ${formatUsd(budgetCents)} budget${left}.` };
  return { ...base, status: "pass", detail: `What you still need costs about ${cost}, within your ${formatUsd(budgetCents)} budget${left}.` };
}

export function solderingCheck(doc: ProjectDoc, spec: typeof partSpec = partSpec): Check {
  const base = { id: "f.soldering", group: "soldering", label: "Soldering" } as const;
  // Wires, screws and the adapter have nothing to solder, so a missing spec says nothing about them.
  const ids = [...new Set(doc.parts.map((l) => l.partId))].filter((id) => getPart(id).category !== "consumable");
  const needs = ids.filter((id) => spec(id)?.solder === "needs");
  const may = ids.filter((id) => spec(id)?.solder === "may-need");
  const noSpec = ids.filter((id) => !spec(id));
  const can = doc.intake?.canSolder;
  const need = `${upper(partList(needs))} ${needs.length === 1 ? "needs" : "need"} soldering`;
  if (needs.length && can === "no") return { ...base, status: "fail", detail: `${need}, and you said you can't solder.`, fix: GO_PARTS };
  if (needs.length && can !== "yes") return { ...base, status: "unknown", detail: `${need}, and you haven't said whether you can solder.` };
  if (may.length) return { ...base, status: "unknown", detail: `${upper(partList(may))} may come with loose pins: check that the listing says the pins are already soldered.`, fix: GO_PARTS };
  if (noSpec.length) return { ...base, status: "unknown", detail: `Poiara doesn't know whether ${partList(noSpec)} ${noSpec.length === 1 ? "comes" : "come"} with the pins soldered: check the listing.`, fix: GO_PARTS };
  if (needs.length) return { ...base, status: "pass", detail: `${need}, and you said you can solder.` };
  return { ...base, status: "pass", detail: "The part specs ask for no soldering." };
}

const NEEDS_WIFI: FeatureId[] = ["clock", "reminders"];
const NEEDS_SERVER: FeatureId[] = ["speech", "voice"];

function online({ doc }: CheckContext): Check[] {
  const base = { id: "f.online", group: "online", label: "Wi-Fi" } as const;
  const on = enabledOf(doc);
  const names = (ids: FeatureId[]) => ids.filter((id) => on.includes(id)).map((id) => `"${FEATURES[id].name}"`);
  const wifi = names(NEEDS_WIFI);
  const server = names(NEEDS_SERVER);
  const need = (list: string[], what: string) => (list.length ? [`${listOf(list)} ${list.length === 1 ? "needs" : "need"} ${what}`] : []);
  const needs = [...need(wifi, "Wi-Fi"), ...need(server, "Wi-Fi and Poiara's speech server")].join("; ");
  if (!needs) return [{ ...base, status: "pass", detail: "No feature in this design needs Wi-Fi." }];
  switch (doc.intake?.wifi) {
    case "yes":
      return [{ ...base, status: "pass", detail: `${needs}; you said there is Wi-Fi where the bot will sit.` }];
    case "no":
      return [{ ...base, status: "fail", detail: `${needs}; you said there is no Wi-Fi where the bot will sit.`, fix: GO_BOT }];
    case "restricted":
      return [{ ...base, status: "unknown", detail: `${needs}; an office or school network may not let the bot join, so ask before you build.` }];
    default:
      return [{ ...base, status: "unknown", detail: `${needs}; you haven't said whether there is Wi-Fi where the bot will sit.` }];
  }
}

function measurements({ doc }: CheckContext): Check[] {
  return measurableParts(doc.parts).map((id) => ({
    id: `f.measure.${id}`,
    group: "measurements",
    label: getPart(id).name,
    ...(isMeasured(doc, id)
      ? { status: "pass", detail: `You confirmed yours measures ${sizeText(id)}.` }
      : { status: "unknown", detail: `Not measured yet: the print is made for ${sizeText(id)}, ${DATASHEET}.` }),
  }));
}

/** With no parts there is nothing to work out: an empty design must not collect passes. */
const withParts = (provider: CheckProvider): CheckProvider => (ctx) => (ctx.doc.parts.length ? provider(ctx) : []);

/** One provider per subject, so one that throws takes only its own rows with it. */
export const checks: CheckProvider[] = [
  withParts(requirements),
  unsupported,
  ...[availability, power, hubConnections, boardPins, pinAssignment, wiring, fit, motion, (ctx: CheckContext) => [budgetCheck(ctx)], (ctx: CheckContext) => [solderingCheck(ctx.doc)], online, measurements].map(withParts),
];
