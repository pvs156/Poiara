/** What a design does, and how it is used once it is built, in the words of the printed guide. From the design as it is now, never from what was first typed. Pure. */
import { ruleErrors } from "@/behavior/rules";
import { sayRule, sayWhen } from "@/behavior/say";
import { FEATURES } from "@/catalog/features";
import { buttonOf } from "@/catalog/roles";
import type { ProjectDoc } from "@/model/project";
import { botAddress } from "./steps";

const running = (p: ProjectDoc) => {
  const broken = new Set(ruleErrors(p).map((e) => e.ruleId));
  return (p.behavior?.rules ?? []).filter((r) => r.on && !broken.has(r.id));
};

export const whatItDoes = (p: ProjectDoc): string[] => [
  ...p.features.filter((f) => f.enabled).map((f) => `${FEATURES[f.id].name}: ${FEATURES[f.id].description}`),
  ...running(p).map((r) => `${sayRule(r)} ${sayWhen(r.when)}`),
];

export function howToUse(p: ProjectDoc): string[] {
  const on = new Set(p.features.filter((f) => f.enabled).map((f) => f.id));
  const timed = running(p).some((r) => r.when.kind === "at" || r.when.kind === "every");
  const button = !!buttonOf(p.parts);
  return [
    "Leave it plugged into the charger. It starts by itself when it gets power.",
    ...(on.has("reminders") ? [`To add a reminder, open ${botAddress(p)} on a phone or computer on the same Wi-Fi.`] : []),
    ...(button && (on.has("reminders") || timed) ? ["A short press of the button stops a reminder."] : []),
    ...(on.has("reminders") || timed ? ["A reminder that comes while the bot is unplugged is missed: it is not shown later."] : []),
    ...(on.has("voice") ? ["Hold the button while you ask it something, then let go."] : []),
    "To change what it does by itself, change your design in Poiara and install the software again through the same USB port.",
  ];
}
