/** Which buttons under a message still do something, with words that are still true. Pure. */
import { buttonOf } from "@/catalog/roles";
import { messageOf } from "@/behavior/say";
import { noddingBlocked } from "@/catalog/nodding";
import { freeTimeFor } from "@/chat/edits";
import { ideaEdits } from "@/chat/ideas";
import type { ChatAction } from "@/chat/outcome";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf } from "@/model/v1/brief";
import { planRuleRun } from "@/sim/ruleRun";

/** Under a version with other rules than the design on show: its preview plays it as it was. The rest would change, or be about, another design than the one they stand under. */
export const pastActions = (actions: ChatAction[], then: ProjectDoc): ChatAction[] => liveActions(actions.filter((a) => a.kind === "preview"), then);

/** For the design as it is now. */
export function liveActions(actions: ChatAction[], doc: ProjectDoc): ChatAction[] {
  const rules = doc.behavior?.rules ?? [];
  return actions.flatMap((a): ChatAction[] => {
    switch (a.kind) {
      case "idea":
        return ideaEdits(a.idea, doc) ? [a] : [];
      case "preview": {
        const run = planRuleRun(doc, a.ruleId);
        return "why" in run ? [] : [{ ...a, label: `Preview ${run.label}` }];
      }
      case "edit-rule": {
        const rule = rules.find((r) => r.id === a.ruleId);
        return rule ? [{ ...a, label: rule.on ? "Edit schedule" : "Set the time" }] : [];
      }
      case "allow":
        return exclusionsOf(doc).includes(a.what) ? [a] : [];
      case "keep-until-dismissed": {
        const goes = rules.some((r) => r.on && messageOf(r));
        return goes && !buttonOf(doc.parts) && !exclusionsOf(doc).includes("button") ? [a] : [];
      }
      case "without-nodding":
        return noddingBlocked(doc) ? [a] : [];
      case "move-rule":
        return rules.some((r) => r.id === a.ruleId && !r.on && freeTimeFor(doc, r)) ? [a] : [];
      case "printer":
        return doc.parts.length && !doc.printer ? [a] : [];
      case "costs":
        return doc.parts.length ? [a] : [];
    }
  });
}
