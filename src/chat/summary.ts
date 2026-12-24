/** A compact plain-text summary of a design, sent with each chat message so the AI can answer questions about it. */
import { sayRule, sayWhen } from "@/behavior/say";
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { partSpec } from "@/catalog/partSpecs";
import { bomRows } from "@/derive/selectParts";
import { shownDone } from "@/guide/progress";
import { buildGuide } from "@/guide/steps";
import { wiresNeeded } from "@/sourcing/need";
import { NODDING_TITLE, noddingBlocked } from "@/catalog/nodding";
import { EXCLUSIONS } from "@/derive/resolve";
import { STYLES } from "@/geometry/styles";
import { roundMm } from "@/geometry/fit";
import type { FitIssue } from "@/geometry/types";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf } from "@/model/v1/brief";
import { isBuilt } from "@/model/built";
import { OWN_CABLE } from "@/geometry/wiring";
import { isScreen } from "@/catalog/roles";
import { SUMMARY_MAX_BYTES } from "./limits";

export { SUMMARY_MAX_BYTES };

const jumpersIn = (doc: ProjectDoc): number => wiresNeeded(doc, "wires-dupont-ff-20");

const NAME_MAX_CHARS = 200;

/** User-written text can hold newlines or control characters; collapse them so it cannot start a new summary line. */
const oneLine = (s: string) => s.replace(/[\s\p{Cc}]+/gu, " ").trim();

const bytes = (s: string) => new TextEncoder().encode(s).length;

/**
 * The design as plain text: name, body and sizes, enabled features, parts, pin map, fit issues, guide steps done
 * and whether it is built. Over SUMMARY_MAX_BYTES, the pin map is cut first (from the end), then the parts.
 */
export function designSummary(doc: ProjectDoc, issues: FitIssue[]): string {
  const style = STYLES[doc.shell.styleId];
  const p = doc.shell.params;
  const name = oneLine(doc.prompt);
  const capped = name.length > NAME_MAX_CHARS ? name.slice(0, NAME_MAX_CHARS) + "…" : name;

  const features = doc.features.filter((f) => f.enabled).map((f) => FEATURES[f.id].name);
  const parts = doc.parts.map((l) => `- ${getPart(l.partId).name} × ${l.qty}`);
  const pins = doc.pins.map((pin) => `- ${getPart(pin.partId).name}.${pin.partPin} → ${pin.boardPin}`);
  const fit = issues.map((i) => `- ${i.message}`);
  // The guide's own rule: a step that has to be done again is still in `completed`, but it is not done.
  const steps = buildGuide(doc);
  const shown = shownDone(doc, steps);
  const done = steps.filter((s) => shown.has(s.id)).map((s) => s.title);

  const stripped = doc.pins.filter((x) => x.partId === "usbc-power-in").length;
  const cabled = doc.pins.length - jumpersIn(doc);
  const loose = doc.parts.filter((l) => (partSpec(l.partId)?.solder ?? "none") !== "none").map((l) => getPart(l.partId).name.split(/,| with /)[0]);
  const cables = [...new Set(doc.pins.filter((x) => jumpersIn(doc) < doc.pins.length && OWN_CABLE.includes(x.partId)).map((x) => (isScreen(x.partId) ? "the screen's" : "the button's")))];
  const building = doc.parts.length
    ? [
        `Wiring: ${jumpersIn(doc)} jumper wires${cabled ? `, and ${cabled} more in ${cables.join(" and ")} own cable` : ""}. ${stripped ? `${stripped} of them need one end cut and stripped for a screw terminal, the rest push on` : "They push on"}. The build guide shows each one`,
        ...(loose.length ? [`Soldering: some shops sell these with loose pins or without wires, which then need soldering: ${loose.join(", ")}. Buying them with pins and wires fitted avoids it`] : []),
        `Build guide: ${steps.length} steps`,
      ]
    : [];

  const head = [
    `Name: ${capped}`,
    `Body: ${style.name}, ${roundMm(p.width)} × ${roundMm(p.depth)} × ${roundMm(p.height)} mm, corner radius ${roundMm(p.cornerRadius)} mm, head height ${roundMm(p.headHeight)} mm, neck gap ${roundMm(p.neckGap)} mm, face size ${p.faceScale}, colour ${oneLine(p.color)}`,
    `Ruled out: ${exclusionsOf(doc).length ? exclusionsOf(doc).map((x) => EXCLUSIONS[x].name).join(", ") : "nothing"}`,
    ...(doc.behavior?.rules ?? []).map((r) => oneLine(`Rule ${r.id} (${r.on ? "on" : "off"}): ${sayRule(r)} ${sayWhen(r.when)}`)),
    ...(doc.behavior?.quietHours ? [`Quiet hours: no sound from ${doc.behavior.quietHours.from} to ${doc.behavior.quietHours.to}, and timed messages are skipped then`] : []),
    ...(doc.parts.length ? [`Parts cost: about $${Math.round(bomRows(doc.parts, "US").reduce((a, r) => a + r.total, 0))} in all (US prices, before shipping and plastic)`] : []),
    ...building,
    ...(noddingBlocked(doc) ? [`${NODDING_TITLE}: this design is a preview. It can be designed and tried on screen, but not bought, printed or installed until nodding is taken off`] : []),
    `Features: ${features.length ? features.join(", ") : "none"}`,
  ];
  const tail = [
    ...(fit.length ? ["Fit issues:", ...fit] : ["Fit issues: none"]),
    `Guide steps done: ${done.length ? done.join(", ") : "none"}`,
    `built: ${isBuilt(doc) ? "yes" : "no"}`,
  ];

  const render = (pinLines: string[], partLines: string[], cut: boolean) => {
    const pinBlock = pinLines.length || !cut ? ["Pin map:", ...pinLines] : ["Pin map: cut to fit the size limit"];
    const partBlock = partLines.length ? ["Parts:", ...partLines] : ["Parts: none"];
    return [...head, ...partBlock, ...pinBlock, ...tail].join("\n");
  };

  let pinLines = pins;
  let partLines = parts;
  let cut = false;
  let text = render(pinLines, partLines, cut);
  while (bytes(text) > SUMMARY_MAX_BYTES && pinLines.length) {
    pinLines = pinLines.slice(0, -1);
    cut = true;
    text = render(pinLines, partLines, cut);
  }
  while (bytes(text) > SUMMARY_MAX_BYTES && partLines.length) {
    partLines = partLines.slice(0, -1);
    text = render(pinLines, partLines, cut);
  }
  return text;
}
