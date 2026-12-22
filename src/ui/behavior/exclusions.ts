/** What the person ruled out, against what a rule can do. Pure. */
import { whyNotAction, whyNotWhen } from "@/behavior/rules";
import { EXCLUSIONS, resolveFeatures } from "@/derive/resolve";
import type { ProjectDoc } from "@/model/project";
import type { Action, Rule, When } from "@/model/v1/behavior";
import { exclusionsOf, type ExclusionId } from "@/model/v1/brief";

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
export const askedFor = (what: ExclusionId[]) => `You asked for ${list(what.map((x) => EXCLUSIONS[x].name))}`;

/** The exclusions this action goes against. A bot with a speaker still makes sounds when only the buzzer is out. */
export function actionRuledOut(doc: ProjectDoc, kind: Action["kind"]): ExclusionId[] {
  const speaker = doc.parts.some((l) => l.partId === "amp-max98357a");
  return exclusionsOf(doc).filter((x) => (kind === "sound" ? x === "sound" || (x === "buzzer" && !speaker) : kind === "nod" && x === "motion"));
}
export function whenRuledOut(doc: ProjectDoc, kind: When["kind"]): ExclusionId[] {
  const excluded = exclusionsOf(doc);
  if (kind === "button") return excluded.filter((x) => x === "button");
  return kind === "reminder" ? resolveFeatures(["reminders"], excluded).dropped.map((d) => d.by) : [];
}

/** As whyNotAction, but it never advises turning on what the person ruled out. */
export const cantDo = (doc: ProjectDoc, kind: Action["kind"]): string | null => {
  const out = actionRuledOut(doc, kind);
  return out.length ? `${askedFor(out)}.` : whyNotAction(doc, kind);
};
export const cantWhen = (doc: ProjectDoc, kind: When["kind"]): string | null => {
  const out = whenRuledOut(doc, kind);
  return out.length ? `${askedFor(out)}.` : whyNotWhen(doc, kind);
};

/** The rule without the actions that were ruled out. */
export const allowedPart = (doc: ProjectDoc, rule: Rule): Rule => {
  const left = rule.do.filter((a) => !actionRuledOut(doc, a.kind).length);
  return left.length === rule.do.length ? rule : { ...rule, do: left };
};
