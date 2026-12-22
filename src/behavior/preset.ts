/** The one ready-made rule, the rule "Add a rule" starts with, and rule ids. Pure. */
import type { ProjectDoc } from "@/model/project";
import type { Action, Behavior, Rule, When } from "@/model/v1/behavior";
import { whyNotAction, whyNotWhen } from "./rules";
import { DAY_MINUTES, ruleMoments, toHhMm } from "./schedule";

export const WEEKDAYS = [1, 2, 3, 4, 5];
export const PRESET_NAME = "Weekday hydration reminder";

/** Monday to Friday, every 60 minutes from 09:00 to 17:00: a message and the alarm sound. */
export function hydrationReminder(id: string): Rule {
  return {
    id,
    on: true,
    when: { kind: "every", everyMin: 60, from: "09:00", to: "17:00", days: [...WEEKDAYS] },
    do: [
      { kind: "message", text: "Time to drink some water" },
      { kind: "sound", sound: "alarm" },
    ],
  };
}

/** Why this bot can't run the preset, or null. */
export function whyNotPreset(doc: ProjectDoc): string | null {
  const rule = hydrationReminder("preset");
  return whyNotWhen(doc, rule.when.kind) ?? rule.do.map((a) => whyNotAction(doc, a.kind)).find((why) => why !== null) ?? null;
}

/** Whether the design already has the preset, unchanged. */
export function hasPreset(behavior: Behavior | undefined): boolean {
  const same = (r: Rule) => JSON.stringify([r.when, r.do]) === JSON.stringify([hydrationReminder("").when, hydrationReminder("").do]);
  return (behavior?.rules ?? []).some(same);
}

/** A short id no rule of this design has. It is the key the bot remembers a firing by, so ids are not reused. */
export function newRuleId(behavior: Behavior | undefined, random: () => number = Math.random): string {
  const taken = new Set((behavior?.rules ?? []).map((r) => r.id));
  for (;;) {
    const id = `r${Math.floor(random() * 36 ** 6).toString(36).padStart(6, "0")}`;
    if (!taken.has(id)) return id;
  }
}

/** A weekday time, 09:00 or the next free five minutes after it, at which no other rule fires. */
function freeTime(behavior: Behavior | undefined): string {
  const taken = new Set((behavior?.rules ?? []).filter((r) => r.on).flatMap((r) => [...ruleMoments(r.when, behavior?.quietHours)]));
  for (let k = 0; k < DAY_MINUTES; k += 5) {
    const time = toHhMm((9 * 60 + k) % DAY_MINUTES);
    const mine = ruleMoments({ kind: "at", time, days: WEEKDAYS }, behavior?.quietHours);
    if (mine.size && ![...mine].some((m) => taken.has(m))) return time;
  }
  return "09:00";
}

export const freshAction = (kind: Action["kind"]): Action => (kind === "message" ? { kind, text: "Hello!" } : kind === "sound" ? { kind, sound: "chime" } : { kind });

/** A fresh `when` of this kind. Days and window times are taken over from `from` where both kinds have them. */
export function freshWhen(kind: When["kind"], behavior?: Behavior, from?: When): When {
  const days = from && "days" in from ? from.days : [...WEEKDAYS];
  if (kind === "at") return { kind, time: from?.kind === "every" ? from.from : freeTime(behavior), days };
  if (kind === "every") return { kind, everyMin: 60, from: "09:00", to: "17:00", days };
  return { kind };
}

/** The rule "Add a rule" starts with: the first trigger and the first action this bot can do. */
export function newRule(doc: ProjectDoc, id: string): Rule {
  const when = (["at", "button", "startup"] as const).find((k) => !whyNotWhen(doc, k)) ?? "startup";
  const action = (["message", "sound", "nod"] as const).find((k) => !whyNotAction(doc, k)) ?? "message";
  return { id, on: true, when: freshWhen(when, doc.behavior), do: [freshAction(action)] };
}
