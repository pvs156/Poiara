/** Rules in plain words: for the Behavior tab, the build pack and the build guide. Pure. */
import type { ProjectDoc } from "@/model/project";
import type { Action, Rule, When } from "@/model/v1/behavior";
import { DAY_NAMES, ruleErrors } from "./rules";
import { designTimeZone } from "./settings";

/** Monday first, the way the tab shows them. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

export function describeDays(days: number[]): string {
  const on = WEEK_ORDER.filter((d) => days.includes(d));
  if (!on.length) return "on no day";
  if (on.length === 7) return "every day";
  if (on.join() === "1,2,3,4,5") return "Monday to Friday";
  return `on ${list(on.map((d) => DAY_NAMES[d]))}`;
}

export function describeWhen(when: When): string {
  switch (when.kind) {
    case "startup":
      return "When the bot starts";
    case "at":
      return `At ${when.time}, ${describeDays(when.days)}`;
    case "every":
      return `Every ${when.everyMin} minutes from ${when.from} to ${when.to}, ${describeDays(when.days)}`;
    case "button":
      return "When the button is pressed";
    case "reminder":
      return "When a reminder goes off";
  }
}

export function describeAction(a: Action): string {
  switch (a.kind) {
    case "message":
      return `show "${a.text}"`;
    case "happy":
      return "smile";
    case "sound":
      return a.sound === "alarm" ? "sound the alarm" : "play a chime";
    case "nod":
      return "nod";
  }
}

/** The same on a bot that says its messages out loud. A start-up message is only shown: the bot can't know yet if it is night. */
export const describeSpokenRule = (r: Rule): string => ruleWords(r, r.when.kind !== "startup");
export const describeRule = (r: Rule): string => ruleWords(r, false);
function ruleWords(r: Rule, loud: boolean): string {
  const doing = (a: Action) => (loud && a.kind === "message" ? `show and say "${a.text}"` : describeAction(a));
  return `${describeWhen(r.when)}: ${r.do.length ? list(r.do.map(doing)) : "do nothing"}.`;
}

/** What quiet hours do, in one place so the tab and the pack say the same. */
export const QUIET_COPY = "During quiet hours, rules that run at a time are skipped. Reminders you add on the bot still show their text, with no sound or motion. Button and startup rules still run, and nothing is spoken.";
export const INSTALL_COPY = "Rules reach the bot when you install. A built bot keeps its old rules until then.";

/** behavior/rules.txt in the build pack. `browserZone` is used when the design names no zone. */
export function rulesText(doc: ProjectDoc, designName: string, browserZone: string): string {
  const { rules = [], quietHours } = doc.behavior ?? {};
  const errors = ruleErrors(doc);
  const speaks = doc.features.some((f) => f.enabled && f.id === "speech");
  const lines = rules.map((r, i) => {
    const why = !r.on ? "Off: not sent to the bot." : errors.filter((e) => e.ruleId === r.id).map((e) => `Not sent to the bot: ${e.message}`).join("\n   ");
    return `${i + 1}. ${(speaks ? describeSpokenRule : describeRule)(r)}${why ? `\n   ${why}` : ""}`;
  });
  return `${designName}: behavior rules
${"=".repeat(designName.length + 16)}

Time zone: ${designTimeZone(doc, browserZone)}
Quiet hours: ${quietHours && quietHours.from !== quietHours.to ? `${quietHours.from} to ${quietHours.to}` : "none"}

${lines.length ? lines.join("\n") : "No rules."}

${INSTALL_COPY}
${QUIET_COPY}
Rules that run at a time wait until the bot has set its clock over Wi-Fi. A time that is missed, because the bot
was off or offline, is not made up for later.
Untested on hardware: watch the first few on your own bot.
`;
}
