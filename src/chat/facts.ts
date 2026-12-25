/**
 * What is true of every Poiara bot, in one place: the model reads it with the design, and the chat answers from it when
 * there is no model. tests/v1/chat/facts.test.ts holds what can be checked against the simulator, the catalogue and the
 * privacy page. Pure.
 */
import { getPart } from "@/catalog/parts";
import { partSpec } from "@/catalog/partSpecs";
import { bomRows } from "@/derive/selectParts";
import { buildGuide } from "@/guide/steps";
import { EMOJI_LIST, EMOJI_SHOWN } from "@/emoji/text";
import type { FeatureId } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import { TEMPLATES } from "@/catalog/templates";
import { BODY_FIGURES, printText } from "@/landing/figures";
import { CAN_BUILD } from "@/intake/clarify";
import { NODDING_CAN_BE_BUILT, NODDING_NOTE } from "@/catalog/nodding";

export const USUAL_COST = { from: 30, to: 75 };
const SHOPS = "Amazon and AliExpress";

const WIFI = "It needs Wi-Fi to set its clock. Without Wi-Fi it shows no time, and timed messages and reminders don't run; a face still blinks. Once set, the clock carries on if the Wi-Fi drops.";
const POWER = "It is powered through one USB-C cable that stays plugged in. There is no battery, so nothing to charge, and it can't run on one.";
const POWER_CUT = "A power cut doesn't erase anything: reminders and rules are saved on the robot. When the power is back it sets its clock over Wi-Fi again. A message that was due while it was off is not shown later.";
const BUYING = `Every part in the parts list has a link to a shop, ${SHOPS}. Poiara doesn't sell parts, and you print the body on a 3D printer or have a print service do it.`;
const COST = `Parts for one robot usually come to about $${USUAL_COST.from} to $${USUAL_COST.to} (US prices, before shipping and plastic).`;
const LACKS = "It can't play music or videos, show the weather or news, control lights or work with Alexa or Google Home, see (no camera), drive around, or be worn. It stands on a desk.";
const MOVES_NOT = "No, it can't move around, follow you or carry things. It stands on a desk and stays plugged in.";
const EMOJI_FACT = `Its screen shows short messages in plain letters, with up to ${EMOJI_SHOWN} emoji above the words. It can draw these: ${EMOJI_LIST}`;
const ONE_COLOUR = "The whole body is one colour of plastic.";
const NOBODY_YET = "Nobody has put one of these designs together yet, so nothing about building it is tested.";

const NO_PRINTER = "You don't need your own 3D printer. A print service can make the body from the STL files in the build pack; ask them for the price first. The files are under More, Export.";
const SAFETY = "Poiara can't promise that: nobody has built one yet. It is designed to stay plugged in, on a 5 V USB-C charger. Unplug it if anything gets hot or smells, and don't leave it on alone until you have watched it for a while.";
const CAN_DO = `${CAN_BUILD} I design the body, choose the parts, plan the wiring and prepare the software, and a guide shows how to put it together.`;

const hears = (on: readonly FeatureId[]) => on.includes("voice");
const speaks = (on: readonly FeatureId[]) => on.includes("speech") || on.includes("voice");
/** What leaves the robot. The same as src/app/privacy/page.tsx. */
export function privacyFact(on: readonly FeatureId[]): string {
  if (hears(on)) return "It listens only while you hold its button. That recording is sent to Poiara's server and on to Cloudflare, which turns it into text, and an AI model reached through OpenRouter works out the answer. Poiara doesn't keep it. Nothing is recorded at any other time.";
  if (speaks(on)) return "It has no microphone, so it can't hear or record you. The text it says out loud is sent to Poiara's server and on to Cloudflare to be turned into speech. Poiara doesn't keep it.";
  return "It has no microphone and no camera, so it can't hear, record or see you.";
}

/** The facts for the model, one a line. `on`: this design's features. */
export const factLines = (on: readonly FeatureId[]): string[] => [WIFI, POWER, POWER_CUT, privacyFact(on), BUYING, COST, LACKS, EMOJI_FACT, ONE_COLOUR, NOBODY_YET, ...(NODDING_CAN_BE_BUILT ? [] : [`Nodding: ${NODDING_NOTE}`])];

/** What building this one takes, from the design itself. */
function buildingFact(doc: ProjectDoc): string {
  if (!doc.parts.length) return `You print the body, push the parts in and join them with jumper wires; a guide shows each step. ${NOBODY_YET}`;
  const loose = doc.parts.filter((l) => (partSpec(l.partId)?.solder ?? "none") !== "none").map((l) => getPart(l.partId).name);
  return `The guide has ${buildGuide(doc).length} steps and ${doc.pins.length} wires, and shows each one. ${loose.length ? "Some parts may come with loose pins that need soldering; buy them with pins fitted to avoid that. " : "Nothing on its parts list should need soldering. "}${NOBODY_YET}`;
}
/** How long it takes: the printer's hours are an estimate, the person's own time is a guess. */
function timeFact(doc: ProjectDoc): string {
  const own = TEMPLATES.map((t) => t.assemblyMinutes);
  return `We guess ${Math.min(...own.map((t) => t.min))}–${Math.max(...own.map((t) => t.max))} minutes to put one together. Nobody has timed a build yet. Printing the body takes the printer about ${printText(BODY_FIGURES[doc.shell.styleId])}; that is an estimate too.`;
}
function sizeFact(doc: ProjectDoc): string {
  const p = doc.shell.params;
  const cm = (mm: number) => Math.round(mm / 10);
  return `It is about ${cm(p.width)} cm wide, ${cm(p.depth)} cm deep and ${cm(p.height + p.neckGap + p.headHeight)} cm tall. Say "make it smaller" or "make it bigger" to change that.`;
}
const costFact = (doc: ProjectDoc): string => (doc.parts.length ? `The parts for this one come to about $${Math.round(bomRows(doc.parts, "US").reduce((a, r) => a + r.total, 0))} (US prices, before shipping and plastic).` : COST);

const SAFE = /^(?!.*\b(?:data|passwords?|wi-?fi|privacy|private|recordings?|voice|account)\b).*\b(?:safe|safely|safety|dangerous|fire|overheat\w*|electrocut\w*)\b/i;
const ANSWERS: [RegExp, (doc: ProjectDoc, on: FeatureId[]) => string][] = [
  [/\bemojis?\b|\bemoticons?\b/i, () => EMOJI_FACT],
  [/\b(?:it|he|she|(?:ro)?bot)\s+(?:also\s+)?(?:follow\s+(?:me|us|him|her|them)|fly|walk|drive|roll|climb|swim|move\s+around|(?:bring|fetch|carry)\s+(?:me|us|my|the|things))\b/i, () => MOVES_NOT],
  [/\b(?:no|not|don'?t|dont|without|haven'?t|need|lack|borrow)\b[^.?!]*\bprinter\b|\bprint(?:ing)?\s+(?:service|shop)\b/i, () => NO_PRINTER],
  [SAFE, () => SAFETY],
  [/^(?!.*\b(?:arrive|ship\w*|deliver\w*|charg\w*|battery)\b).*\bhow\s+(?:long|much\s+time|many\s+(?:hours|minutes))\b[^.?!]*\b(?:build|make|print\w*|assemble|put|take|need)\b/i, (doc) => timeFact(doc)],
  [/^(?!.*\b(?:screen|display|screws?|cables?|wires?|printer|bed|button|speaker|board|files?|download)\b).*\b(?:how\s+(?:big|large|small|tall|wide|deep|high)|what\s+size|dimensions|measurements)\b/i, (doc) => sizeFact(doc)],
  [/\bwhat\s+(?:can|do|could)\s+you\s+(?:do|make|build)\b|\bhow\s+does\s+(?:this|poiara)\s+work\b/i, () => CAN_DO],
  [/\b(?:batter(?:y|ies)|charg(?:e|ed|es|ing|er)|plug(?:ged)?|portable|cordless|unplugged|usb|travel)\b/i, () => POWER],
  [/\b(?:power\s*(?:cuts?|outages?|goes|fails?|loss)|outages?|unplug\w*|lose\s+power|black\s?outs?|forget\s+(?:everything|it\s+all|my))\b/i, () => POWER_CUT],
  [/\b(?:record\w*|privacy|private|spy\w*|microphone|mic|my\s+(?:voice|data)|hear\s+(?:me|what|us)|listen(?:s|ing)?\s+(?:to\s+(?:me|us)|all)|eavesdrop\w*)\b/i, (_, on) => privacyFact(on)],
  [/\b(?:wi-?fi|internet|offline|online|router)\b/i, () => WIFI],
  [/\b(?:buy|shops?|stores?|order|purchase|amazon|aliexpress|get\s+(?:the|these)\s+(?:parts|bits))\b/i, () => BUYING],
  [/\b(?:cost|costs|price|prices|expensive|cheap|how\s+much|budget)\b/i, (doc) => costFact(doc)],
  [/\b(?:solder\w*|(?:i|we|me)\s+(?:\w+\s+)?build|build\s+(?:it|this|one)|put\s+(?:it|this|one|that)\s+together|assemble|hard|difficult|beginner|how\s+long|tools?|really\s+do\s+this|make\s+(?:it|this|one)\s+myself|safe|steps)\b/i, (doc) => buildingFact(doc)],
  [/\b(?:alexa|siri|google|smart\s*home|lights?|music|spotify|weather|news|camera|see\s+me|drive|wheels|wrist|wear|videos?|tv\s+shows?)\b/i, () => LACKS],
];

/** The start of a question of its own: "and do I have to solder". */
const ASKS = /^(?:and\s+|also\s+)*(?:what|why|how|when|where|which|who|do|does|is|are|can|could|will|would|should)\b/i;

/** An answer from the facts when there is no model, or null. Two questions in one message get an answer each. */
export function factAnswer(question: string, doc: ProjectDoc): string | null {
  const on = doc.features.filter((f) => f.enabled).map((f) => f.id);
  // "Is my data private and is it safe?" is about the data in both halves.
  const answer = (q: string) => ANSWERS.find(([re]) => re.test(q) && (re !== SAFE || re.test(question)))?.[1](doc, on);
  const asked = question.split(/[?.!,;]+|\band\b/i).map((q) => q.trim()).filter((q) => ASKS.test(q));
  const each = asked.length > 1 ? [...new Set(asked.flatMap((q) => answer(q) ?? []))] : [];
  return each.length ? each.join(" ") : (answer(question) ?? null);
}
