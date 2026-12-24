/**
 * What this bot can do, and what is wrong with each rule. Pure. Must not import src/derive/design.ts or
 * src/firmware/settings.ts: the settings image is compiled from the rules this file accepts.
 */
import type { ProjectDoc } from "@/model/project";
import type { FeatureId, PartId } from "@/model/ids";
import type { Action, Rule, When } from "@/model/v1/behavior";
import { FEATURES } from "@/catalog/features";
import { STYLES } from "@/geometry/styles";
import { DAY_MINUTES, ruleMoments, toHhMm } from "./schedule";

const SCREENS: PartId[] = ["ips-2.4-st7789", "ips-1.69-st7789", "oled-1.3-sh1106"];
const fitted = (doc: ProjectDoc, ...ids: PartId[]) => doc.parts.some((l) => ids.includes(l.partId));
const turnOn = (...ids: FeatureId[]) => `Turn on ${ids.map((id) => FEATURES[id].name).join(" or ")} on the Bot tab.`;

/** Why this bot can't do this action, or null. The first sentence is the reason, the rest says what to change. */
export function whyNotAction(doc: ProjectDoc, kind: Action["kind"]): string | null {
  switch (kind) {
    case "message":
    case "happy":
      return fitted(doc, ...SCREENS) ? null : `This bot has no screen. ${turnOn("clock", "face")}`;
    case "sound":
      return fitted(doc, "buzzer-passive-12mm", "amp-max98357a") ? null : `This bot has nothing to make a sound with. ${turnOn("alarm-sound")}`;
    case "nod":
      return STYLES[doc.shell.styleId].unavailable.nod ?? (fitted(doc, "servo-sg90") ? null : `This bot has no servo to nod with. ${turnOn("nod")}`);
  }
}

/** Why this trigger can never happen on this bot, or null. */
export function whyNotWhen(doc: ProjectDoc, kind: When["kind"]): string | null {
  const on = (id: FeatureId) => doc.features.some((f) => f.enabled && f.id === id);
  switch (kind) {
    case "startup":
      return null;
    case "at":
    case "every":
      return on("clock") ? null : `This bot doesn't keep the time. ${turnOn("clock")}`;
    case "button":
      return fitted(doc, "button-tact-12mm") ? null : `This bot has no button. ${turnOn("dismiss-button")}`;
    case "reminder":
      return on("reminders") ? null : `This bot doesn't have reminders. ${turnOn("reminders")}`;
  }
}

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type RuleError = { ruleId: string; message: string };

/**
 * Every reason a rule that is on cannot run, in rule order. Rules that are off are not checked. A rule at a fixed
 * time wins its minute, and a repeating one skips it. When two of the same sort run on the same day and minute, the
 * later one carries the error, so the earlier one still reaches the bot. A rule with an error is left out of the bot,
 * so it is in nobody's way.
 */
export function ruleErrors(doc: ProjectDoc): RuleError[] {
  const { rules = [], quietHours } = doc.behavior ?? {};
  const found = rules.map((): string[] => []);
  // minute of the week → position of the rule that has it
  const fixed = new Map<number, number>();
  const repeating = new Map<number, number>();
  const check = (rule: Rule, i: number) => {
    if (!rule.on) return;
    let ok = true;
    const say = (message: string) => {
      ok = false;
      if (!found[i].includes(message)) found[i].push(message);
    };
    const trigger = whyNotWhen(doc, rule.when.kind);
    if (trigger) say(trigger);
    if (!rule.do.length) say("Pick at least one thing for the bot to do.");
    for (const a of rule.do) {
      const why = whyNotAction(doc, a.kind);
      if (why) say(why);
      if (a.kind === "message" && !a.text.trim()) say("Type the message to show.");
    }
    if (rule.when.kind !== "at" && rule.when.kind !== "every") return;
    if (!rule.when.days.length) return say("Pick at least one day.");
    const all = [...ruleMoments(rule.when, quietHours)].sort((a, b) => a - b);
    if (!all.length) return say("This rule never runs: all of its times are inside quiet hours.");
    const taken = rule.when.kind === "at" ? fixed : repeating;
    const moments = rule.when.kind === "at" ? all : all.filter((m) => !fixed.has(m));
    if (!moments.length) return say("This rule never runs: rules at a fixed time have all of its times.");
    const clash = moments.find((m) => taken.has(m));
    if (clash !== undefined)
      say(`Runs at the same time as rule ${taken.get(clash)! + 1} (${DAY_NAMES[Math.floor(clash / DAY_MINUTES)]} at ${toHhMm(clash % DAY_MINUTES)}). Change the time or the days of one of them.`);
    if (ok) for (const m of moments) taken.set(m, i);
  };
  // The fixed ones first: they take their minutes from the repeating ones, wherever they stand in the list.
  rules.forEach((r, i) => r.when.kind !== "every" && check(r, i));
  rules.forEach((r, i) => r.when.kind === "every" && check(r, i));
  return rules.flatMap((r, i) => found[i].map((message) => ({ ruleId: r.id, message })));
}
