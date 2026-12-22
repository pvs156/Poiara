/** Whether a design's behavior rules can run on its bot. Pure. Owner: stream G. */
import type { ProjectDoc } from "@/model/project";
import { encodeSettings, hasTimeZoneRule, settingsFor } from "@/firmware/settings";
import { ruleErrors } from "./rules";
import { DAY_MINUTES, toHhMm, toMinutes } from "./schedule";

export type BehaviorIssue = { /** The rule it is about, or null for the whole behavior. */ ruleId: string | null; severity: "error" | "warning"; message: string };

/** The bot's fonts hold plain ASCII only. */
const UNDRAWABLE = /[^\x20-\x7e]/gu;

/** Whether the settings image holds these rules, with room for what only the install adds (the site's address, the bot's key). */
function fits(doc: ProjectDoc): boolean {
  try {
    encodeSettings(settingsFor(doc, { tz: "x".repeat(45), server: "x".repeat(95), device: "x".repeat(47) }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Errors stop export and install (the check g.behavior); warnings do not. Rules that are off are not checked: they
 * are kept, and they are not sent to the bot.
 */
export function validateBehavior(doc: ProjectDoc): BehaviorIssue[] {
  const b = doc.behavior;
  if (!b) return [];
  const out: BehaviorIssue[] = ruleErrors(doc).map((e) => ({ ...e, severity: "error" }));
  if (!fits(doc)) out.push({ ruleId: null, severity: "error", message: "Too many rules for the bot's memory. Shorten the messages or delete a rule." });
  for (const r of b.rules) {
    if (!r.on) continue;
    const odd = [...new Set(r.do.flatMap((a) => (a.kind === "message" ? (a.text.match(UNDRAWABLE) ?? []) : [])))];
    if (odd.length) out.push({ ruleId: r.id, severity: "warning", message: `The bot's screen can't show ${odd.slice(0, 5).join(" ")}. Use plain letters, numbers and punctuation.` });
    if (r.when.kind === "every" && r.when.from === r.when.to)
      out.push({ ruleId: r.id, severity: "warning", message: `Starts and ends at ${r.when.from}, so it runs once a day. For the whole day, end at ${toHhMm((toMinutes(r.when.from) + DAY_MINUTES - 1) % DAY_MINUTES)}.` });
  }
  if (b.quietHours && b.quietHours.from === b.quietHours.to) out.push({ ruleId: null, severity: "warning", message: "Quiet hours start and end at the same time, so the bot has none." });
  if (b.timeZone && !hasTimeZoneRule(b.timeZone))
    out.push({ ruleId: null, severity: "warning", message: `The bot's firmware has no daylight-saving rule for ${b.timeZone}. Its clock will use the time there today, and can be an hour off after the clocks change.` });
  return out;
}
