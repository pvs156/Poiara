/** Stream F's feasibility checks. Every id starts with "f.". Owner: stream F. */
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { isMeasured, measurableParts, sizeText } from "@/check/measure";
import { requestChecks } from "@/check/requests";
import { budgetCheck, GO_PARTS, solderingCheck } from "@/check/rows";
import { rebuildWiring, wiringProblems } from "@/check/wiring";
import { listOf } from "@/check/words";
import { hasHub } from "@/derive/assignPins";
import { hubPorts, pinBudget, powerBudget } from "@/derive/budgets";
import { checkNodSweep, NOD_RANGE } from "@/geometry/checks";
import { STYLES } from "@/geometry/styles";
import { WIRE_LENGTH, wireToBuy } from "@/geometry/wiring";
import { leftToBuy } from "@/inventory/fit";
import { matchInventory } from "@/inventory/match";
import { FEATURE_IDS, type FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { acquiredQty } from "@/model/v1/sourcing";
import type { Check, CheckContext, CheckFix, CheckProvider } from "../types";

const DATASHEET = "from datasheet figures";
/** The catalogue's sizes and the hub's connections are nominal: parts.ts says they were not read from a data sheet. */
const CATALOGUE = "from catalogue figures";
const CATALOGUE_SIZES = "from Poiara's catalogue sizes, not a datasheet";
const GO_BOT: CheckFix = { label: "Go to Bot", tab: "bot" };

const trimStop = (s: string) => s.replace(/\.$/, "");
const enabledOf = (doc: ProjectDoc): FeatureId[] => FEATURE_IDS.filter((id) => doc.features.some((f) => f.id === id && f.enabled));

function requirements({ doc }: CheckContext): Check[] {
  return enabledOf(doc).map((id) => ({ id: `f.requirement.${id}`, group: "requirements", label: FEATURES[id].name, status: "pass", detail: "Poiara supports this, and it is part of this design." }));
}

const requests = ({ doc }: CheckContext): Check[] => requestChecks(doc);

function availability({ doc, inventory }: CheckContext): Check[] {
  const matches = matchInventory(doc.parts, inventory);
  // Counted as the Parts tab does: what is ordered, received or checked for this design is not still to buy.
  const toBuy = matches.filter((m) => leftToBuy(m, acquiredQty(doc.sourcing, m.partId)) > 0).length;
  const base = { id: "f.availability", group: "parts", label: "Store stock", status: "unknown", fix: GO_PARTS } as const;
  if (matches.length && !toBuy) return [{ ...base, detail: "There is nothing left to buy: you own, ordered or received every part. Poiara can't see store stock or your orders." }];
  const what = toBuy ? `the ${toBuy} ${toBuy === 1 ? "part" : "parts"} you still need` : "these parts";
  return [{ ...base, detail: `Poiara can't see store stock for ${what}: open the store links to confirm.` }];
}

function power({ doc }: CheckContext): Check[] {
  const b = powerBudget(doc.parts);
  const peak = Math.ceil(b.peakMa);
  // The budget counts a part without a current figure as drawing nothing: the sum is then only a lower limit.
  const missing = doc.parts.map((l) => getPart(l.partId)).filter((p) => !p.power && p.pins.some((pin) => pin.kind === "power"));
  if (b.ok && missing.length)
    return [
      {
        id: "f.power",
        group: "power",
        label: "Power supply",
        blocks: true,
        status: "unknown",
        detail: `Draws at least ${peak} mA of the ${b.budgetMa} mA to plan for from a 5V 3A adapter, ${DATASHEET}. The total is not known: there is no current figure for ${listOf(missing.map((p) => `the ${p.name}`))}.`,
      },
    ];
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
  // Only an opened file can hold this. It is not a pass, and not a stop either: the bot may be fed another way.
  if (!short.length && !doc.parts.some((l) => l.partId === "usbc-power-in"))
    return [{ ...base, status: "unknown", detail: "The parts list has no USB-C power input, so Poiara can't say what feeds the power hub; turning a feature off and on again on the Bot tab adds one.", fix: GO_BOT }];
  if (!short.length) return [{ ...base, status: "pass", detail: `The power hub has a connection for every power and ground wire, ${CATALOGUE}.` }];
  return [{ ...base, status: "fail", detail: `This needs more power connections than the power hub has: ${listOf(short.map((r) => `${needed[r]} on ${r}, which has ${has[r]}`))}, ${CATALOGUE}.`, fix: GO_BOT }];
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

function pinAssignment({ doc, pinError }: CheckContext): Check[] {
  // A file that lists a part twice is short of pins without a pin error: the wiring is worked out once per part.
  const problem = pinError ?? (pinBudget(doc.parts).short ? "The board has too few free pins to give every signal wire one of its own." : null);
  return [
    {
      id: "f.pin-assignment",
      group: "wiring",
      label: "A pin for every part",
      ...(problem ? { status: "fail", detail: problem, fix: GO_BOT } : { status: "pass", detail: "Every signal wire can have a board pin of its own." }),
    },
  ];
}

function wiring({ doc, pinError }: CheckContext): Check[] {
  const base = { id: "f.wiring", group: "wiring", label: "Wiring table", blocks: true } as const;
  const problems = wiringProblems(doc);
  if (!problems.length) return [{ ...base, status: "pass", detail: "The wiring table has every wire once, and each goes to the right kind of pin; the real wires are yours to check." }];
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
        : { status: "pass", detail: `Every part has room inside the body, ${CATALOGUE_SIZES}.` }),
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
      return [{ ...base, status: "unknown", detail: `${needs}; ${doc.intake?.wifi === "unknown" ? "you're not sure" : "you haven't said"} whether there is Wi-Fi where the bot will sit.` }];
  }
}

function measurements({ doc }: CheckContext): Check[] {
  return measurableParts(doc.parts).map((id) => ({
    id: `f.measure.${id}`,
    group: "measurements",
    label: getPart(id).name,
    ...(isMeasured(doc, id)
      ? { status: "pass", detail: `You confirmed yours measures ${sizeText(id)}.` }
      : { status: "unknown", detail: `Not measured yet: the print is made for ${sizeText(id)}, ${CATALOGUE_SIZES}.` }),
  }));
}

/** The way of every wire through the body, once it has been worked out. */
function routes({ wires }: CheckContext): Check[] {
  if (!wires) return [];
  const base = { group: "wiring", fix: GO_BOT } as const;
  const stuck = wires.issues.filter((i) => i.code !== "too-long");
  const buy = wireToBuy(wires.routes);
  const room: Check = stuck.length
    ? { ...base, id: "f.wire-room", label: "Room for the wires", status: "fail", detail: stuck[0].message }
    : { ...base, id: "f.wire-room", label: "Room for the wires", status: "pass", detail: `Every one of the ${wires.routes.length} wires has a way through the body and room for its plugs.`, fix: undefined };
  if (buy === WIRE_LENGTH) return [room];
  return [room, { id: "f.wire-length", group: "wiring", label: "Wire length", status: "fail", ...(buy ? { detail: `This body is too big for ${WIRE_LENGTH / 10} cm jumper wires: buy ${buy / 10} cm ones.`, fix: GO_PARTS } : { detail: "This body is too big for ready-made jumper wires. Make it smaller.", fix: GO_BOT }) }];
}

/** With no parts there is nothing to work out: an empty design must not collect passes. */
const withParts = (provider: CheckProvider): CheckProvider => (ctx) => (ctx.doc.parts.length ? provider(ctx) : []);

/** One provider per subject, so one that throws takes only its own rows with it. */
export const checks: CheckProvider[] = [
  withParts(requirements),
  requests,
  ...[availability, power, hubConnections, boardPins, pinAssignment, wiring, routes, fit, motion, (ctx: CheckContext) => [budgetCheck(ctx)], (ctx: CheckContext) => [solderingCheck(ctx.doc)], online, measurements].map(withParts),
];
