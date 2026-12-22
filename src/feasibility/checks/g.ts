/** Stream G's feasibility checks. Every id starts with "g.". Owner: stream G. */
import { validateBehavior } from "@/behavior/validate";
import type { Check, CheckContext, CheckProvider } from "../types";

/** Whether the behavior rules can run on this bot. No row for a design that has none. */
function behaviorCheck({ doc }: CheckContext): Check[] {
  const rules = doc.behavior?.rules ?? [];
  const issues = validateBehavior(doc);
  if (!rules.length && !issues.length) return [];
  const row = { id: "g.behavior", group: "behavior", label: "Behavior rules", fix: { label: "Open Behavior", tab: "behavior" } } as const;
  const say = (list: typeof issues) => {
    const [first, ...more] = list;
    const at = rules.findIndex((r) => r.id === first.ruleId);
    return `${at >= 0 ? `Rule ${at + 1}: ` : ""}${first.message}${more.length ? ` (and ${more.length} more)` : ""}`;
  };
  const errors = issues.filter((i) => i.severity === "error");
  if (errors.length) return [{ ...row, status: "fail", detail: say(errors), blocks: true }];
  if (issues.length) return [{ ...row, status: "unknown", detail: say(issues) }];
  const on = rules.filter((r) => r.on).length;
  return [{ ...row, status: "pass", detail: on ? `This bot has the parts and features for ${on === 1 ? "its rule" : `all ${on} rules that are on`}.` : "All of its rules are off." }];
}

export const checks: CheckProvider[] = [behaviorCheck];
