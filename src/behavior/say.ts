/** A rule in the words a person would use: "“Stretch” at 3 PM, Monday to Friday". Pure. */
import type { Rule, When } from "@/model/v1/behavior";
import { describeDays, WEEK_ORDER } from "./describe";
import { DAY_NAMES } from "./rules";

export const hour12 = (hhmm: string): string => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

const EVERY: Record<number, string> = { 30: "every half hour", 60: "every hour" };
export function sayWhen(when: When): string {
  switch (when.kind) {
    case "at":
      return `at ${hour12(when.time)}, ${describeDays(when.days)}`;
    case "every":
      return `${EVERY[when.everyMin] ?? (when.everyMin % 60 ? `every ${when.everyMin} minutes` : `every ${when.everyMin / 60} hours`)} from ${hour12(when.from)} to ${hour12(when.to)}, ${describeDays(when.days)}`;
    case "startup":
      return "when the bot starts";
    case "button":
      return "when the button is pressed";
    case "reminder":
      return "when a reminder goes off";
  }
}

export const messageOf = (r: Pick<Rule, "do">): string | null => r.do.flatMap((a) => (a.kind === "message" ? [a.text] : []))[0] ?? null;
/** "“Stretch”", or what else the rule does. */
export const sayRule = (r: Pick<Rule, "do">): string => {
  const text = messageOf(r);
  return text ? `“${text}”` : r.do.some((a) => a.kind === "sound") ? "The sound" : r.do.some((a) => a.kind === "nod") ? "The nod" : "The smile";
};

/** The first day and time a timed rule runs, Monday first: where a preview starts. Null for a rule that waits for something else. */
export function firstMoment(when: When): { day: number; time: string; text: string } | null {
  if (when.kind !== "at" && when.kind !== "every") return null;
  const day = WEEK_ORDER.find((d) => when.days.includes(d));
  if (day === undefined) return null;
  const time = when.kind === "at" ? when.time : when.from;
  return { day, time, text: `${DAY_NAMES[day]} at ${hour12(time)}` };
}
