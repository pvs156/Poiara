/** Stream A filled in: one template, real template status, a top-bar item and two slots. */
import type { ProjectDoc } from "@/model/project";
import type { Template } from "@/catalog/templates";
import type { TemplateStatus } from "@/templates/status";
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { newProject } from "@/model/project";
import { restyle } from "@/derive/design";
import { button, mark } from "./mark";

const start = newProject("");
const { color: _color, ...podSizes } = { ...start, ...restyle(start, "pod").patch }.shell.params;
void _color;

export const TEMPLATES: Template[] = [
  {
    id: "desk-clock",
    version: 2,
    name: "Desk clock",
    summary: "A clock with a face for your desk.",
    styleId: "pod",
    features: ["clock", "face"],
    params: podSizes,
    difficulty: "beginner",
    equipment: ["3D printer", "small screwdriver"],
    connectivity: "Wi-Fi, to set the time",
    assemblyMinutes: { min: 30, max: 60 },
    printHours: { min: 5, max: 9 },
    filamentGrams: { min: 90, max: 150 },
    status: "preview",
    evidence: null,
  },
];
export const getTemplate = (id: string): Template | null => TEMPLATES.find((t) => t.id === id) ?? null;

export const templateStatus = (doc: ProjectDoc): TemplateStatus => {
  const t = doc.template && getTemplate(doc.template.id);
  if (!doc.template || !t) return { kind: "none", diffs: [] };
  if (doc.template.version < t.version) return { kind: "older", diffs: [`The library has version ${t.version}`] };
  const diffs = doc.shell.styleId === t.styleId ? [] : ["A different body"];
  return { kind: diffs.length ? "modified" : "matches", diffs };
};
export const templateLabel = (doc: ProjectDoc): string | null => {
  const t = doc.template && getTemplate(doc.template.id);
  if (!doc.template || !t) return null;
  return `${templateStatus(doc).kind === "matches" ? "" : "Modified from "}${t.name} v${doc.template.version}`;
};

export const ext: StreamExt = {
  topbar: [{ id: "library", Item: button("Library") }],
  slots: { "empty.main": mark("a:empty.main"), "topbar.afterBadge": mark("a:afterBadge") },
};
export const pack: PackContributor = { files: () => [] };
export const checks: CheckProvider[] = [
  ({ doc }) => [{ id: "a.template", group: "requirements", label: "Template", status: doc.template ? "pass" : "unknown", detail: doc.template ? "Started from a library design." : "Not started from a library design." }],
];
