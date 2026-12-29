/** Which rules differ between two versions, by name: what each did and when, before and after. Pure. */
import { describeAction } from "@/behavior/describe";
import { sayRule, sayWhen } from "@/behavior/say";
import type { Rule } from "@/model/v1/behavior";
import { canonical } from "./version";

export type RuleChange = {
  id: string;
  /** What it was called before, or is called now when it is new. */
  name: string;
  change: "added" | "removed" | "changed";
  /** When an added or removed rule runs. Empty for a changed one. */
  now: string;
  /** Each thing that differs in a changed rule. */
  parts: { from: string; to: string }[];
};

const runs = (r: Rule) => sayWhen(r.when);
const doing = (r: Rule) => r.do.map(describeAction).join(", ");
const onOff = (r: Rule) => (r.on ? "on" : "off");
const whole = (r: Rule) => `${sayWhen(r.when)}${r.on ? "" : " (off)"}`;

export function ruleChanges(from: Rule[] = [], to: Rule[] = []): RuleChange[] {
  const had = new Map(from.map((r) => [r.id, r]));
  const out = to.flatMap((r): RuleChange[] => {
    const was = had.get(r.id);
    if (!was) return [{ id: r.id, name: sayRule(r), change: "added", now: whole(r), parts: [] }];
    if (canonical(was) === canonical(r)) return [];
    const parts = [runs, doing, onOff].map((say) => ({ from: say(was), to: say(r) })).filter((p) => p.from !== p.to);
    return [{ id: r.id, name: sayRule(was), change: "changed", now: "", parts }];
  });
  const has = new Set(to.map((r) => r.id));
  return [...out, ...from.filter((r) => !has.has(r.id)).map((r): RuleChange => ({ id: r.id, name: sayRule(r), change: "removed", now: whole(r), parts: [] }))];
}
