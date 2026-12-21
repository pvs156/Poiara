"use client";
import { useMemo } from "react";
import { useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import { fitIssuesFor, placementsFor } from "@/geometry/fit";
import { assignPins, PinError } from "@/derive/assignPins";
import { STYLES } from "@/geometry/styles";

/** Everything the panels read from a design: enabled features, fit issues, pin errors, its body and part placements. */
export function deriveProject(project: ProjectDoc) {
  const enabled = project.features.filter((f) => f.enabled).map((f) => f.id);
  const issues = project.parts.length ? fitIssuesFor(project) : [];
  let pinError: string | null = null;
  try {
    if (project.parts.length) assignPins(project.parts);
  } catch (e) {
    pinError = e instanceof PinError ? e.message : String(e);
  }
  const style = STYLES[project.shell.styleId];
  const placements = project.parts.length ? placementsFor(project) : [];
  return { project, enabled, issues, pinError, style, placements };
}
export type Derived = ReturnType<typeof deriveProject>;

export function useDerived(): Derived {
  const project = useProject((s) => s.project);
  return useMemo(() => deriveProject(project), [project]);
}
