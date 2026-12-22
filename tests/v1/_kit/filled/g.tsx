/** Stream G filled in: behavior that reaches the settings image, rules that fire, two tabs, and files in the pack. */
import type { ProjectDoc } from "@/model/project";
import type { Behavior } from "@/model/v1/behavior";
import type { BotSettings } from "@/firmware/settings";
import type { BehaviorIssue } from "@/behavior/validate";
import type { Firing, FiringMoment } from "@/behavior/eval";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { mark } from "./mark";

export const designTimeZone = (doc: Pick<ProjectDoc, "behavior">, fallback: string): string => doc.behavior?.timeZone ?? fallback;

/** A design with rules gets a slower blink and its rules in the image; one without gets nothing. */
export const behaviorSettings = (doc: ProjectDoc): Partial<BotSettings> =>
  doc.behavior?.rules.length ? ({ blink: 9, rules: doc.behavior.rules.map((r) => r.id) } as Partial<BotSettings>) : {};

export const validateBehavior = (doc: ProjectDoc): BehaviorIssue[] =>
  (doc.behavior?.rules ?? []).filter((r) => r.do.some((a) => a.kind === "nod") && doc.shell.styleId === "pod").map((r) => ({ ruleId: r.id, severity: "error", message: "A Pod cannot nod." }));

export const rulesFiring = (behavior: Behavior | undefined, at: FiringMoment): Firing[] =>
  (behavior?.rules ?? []).filter((r) => r.on && r.when.kind === at.event).map((r) => ({ ruleId: r.id, actions: r.do }));

export const ext: StreamExt = { tabs: { behavior: mark("g:behavior"), simulate: mark("g:simulate") } };
export const pack: PackContributor = {
  files: (ctx) => [
    { path: "behavior/rules.txt", data: `${ctx.doc.behavior?.rules.length ?? 0} rules\n` },
    { path: "sim/script.json", data: JSON.stringify(ctx.doc.sim?.script ?? []) },
  ],
};
export const checks: CheckProvider[] = [
  ({ doc }) => validateBehavior(doc).map((issue, i) => ({ id: `g.rule-${i}`, group: "behavior", label: "Behavior", status: "fail", detail: issue.message, blocks: true })),
];
