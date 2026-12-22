/**
 * What was asked for against the design as it is now. Always worked out, never stored, so a report can't go stale. Pure.
 * "met" says that the design does it in software and parts. It never says that a real bot has been built or tried.
 */
import { mapPromptRules } from "@/ai/mapPrompt";
import { sayRule, sayWhen } from "@/behavior/say";
import { ruleErrors } from "@/behavior/rules";
import { FEATURES } from "@/catalog/features";
import { getPart } from "@/catalog/parts";
import { droppedText, EXCLUSIONS, resolveFeatures } from "@/derive/resolve";
import type { ProjectDoc } from "@/model/project";
import { exclusionsOf, type ExclusionId, type Origin } from "@/model/v1/brief";

export type RequirementStatus = "met" | "broken" | "draft" | "conflict" | "unsupported";
export type Requirement = {
  /** Stable while the request stands: "exclude.sound", "rule.<ruleId>", "feature.<id>", "unsupported.<n>". */
  id: string;
  kind: "exclusion" | "rule" | "feature" | "unsupported";
  /** Short, in plain words: "No sound". */
  label: string;
  origin?: Origin;
  /** The person's words, when they are known. */
  said?: string;
  status: RequirementStatus;
  /** One sentence: what in the design shows it. */
  detail: string;
};

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** What in this design goes against an exclusion, by name. */
export function violations(doc: ProjectDoc, what: ExclusionId): string[] {
  const { features, parts } = EXCLUSIONS[what];
  const on = doc.features.filter((f) => f.enabled && features.includes(f.id)).map((f) => FEATURES[f.id].name);
  const fitted = [...new Set([...doc.parts, ...doc.pins].map((x) => x.partId))].filter((id) => parts.includes(id)).map((id) => getPart(id).name);
  const rules = (doc.behavior?.rules ?? []).filter((r) => r.on && r.do.some((a) => (what === "sound" && a.kind === "sound") || (what === "motion" && a.kind === "nod")));
  return [...on, ...fitted, ...rules.map((r) => `the rule ${sayRule(r)}`)];
}

export function requirementsOf(doc: ProjectDoc): Requirement[] {
  const brief = doc.brief;
  const out: Requirement[] = [];
  for (const { what, origin, said } of brief?.exclude ?? []) {
    const wrong = violations(doc, what);
    out.push({
      id: `exclude.${what}`,
      kind: "exclusion",
      label: cap(EXCLUSIONS[what].name),
      origin,
      ...(said ? { said } : {}),
      status: wrong.length ? "broken" : "met",
      detail: wrong.length ? `This design has ${list(wrong)}.` : "No feature, part, wire or rule in this design goes against it.",
    });
  }
  const errors = brief?.rules.length ? ruleErrors(doc) : [];
  for (const { ruleId, origin, said } of brief?.rules ?? []) {
    const rule = doc.behavior?.rules.find((r) => r.id === ruleId);
    if (!rule) continue; // deleted: the request went with it
    const error = errors.find((e) => e.ruleId === ruleId);
    out.push({
      id: `rule.${ruleId}`,
      kind: "rule",
      label: `${sayRule(rule)} ${sayWhen(rule.when)}`,
      origin,
      ...(said ? { said } : {}),
      status: !rule.on ? "draft" : error ? "broken" : "met",
      detail: !rule.on ? "This rule is off, so the bot won't do it yet." : error ? error.message : `A rule in the bot's code does this${rule.do.some((a) => a.kind === "sound") ? ", with a sound" : ", without a sound"}.`,
    });
  }
  for (const d of resolveFeatures(brief?.blocked ?? [], exclusionsOf(doc)).dropped) out.push({ id: `feature.${d.id}`, kind: "feature", label: FEATURES[d.id].name, origin: "described", status: "conflict", detail: droppedText(d) });
  const on = doc.features.filter((f) => f.enabled).map((f) => f.id);
  doc.unsupported.forEach((text, n) => {
    const read = mapPromptRules(text);
    const now = read.features.length > 0 && !read.unsupported.length && read.features.every((f) => on.includes(f));
    out.push({
      id: `unsupported.${n}`,
      kind: "unsupported",
      label: text.replace(/\s+/g, " ").trim() || "A request",
      origin: "described",
      status: now ? "met" : "unsupported",
      detail: now ? `${list(read.features.map((f) => FEATURES[f].name))} in this design ${read.features.length > 1 ? "do" : "does"} this now.` : "Poiara can't build this yet, so it is left out.",
    });
  });
  return out;
}
