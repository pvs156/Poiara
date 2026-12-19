"use client";
import { useMemo } from "react";
import { useProject } from "@/model/store";
import { checkFit } from "@/geometry/checks";
import { assignPins, PinError } from "@/derive/assignPins";
import { STYLES } from "@/geometry/styles";

export function useDerived() {
  const project = useProject((s) => s.project);
  return useMemo(() => {
    const enabled = project.features.filter((f) => f.enabled).map((f) => f.id);
    const issues = project.parts.length ? checkFit(project.parts, project.shell.styleId, project.shell.params) : [];
    let pinError: string | null = null;
    try {
      if (project.parts.length) assignPins(project.parts);
    } catch (e) {
      pinError = e instanceof PinError ? e.message : String(e);
    }
    const style = STYLES[project.shell.styleId];
    const placements = project.parts.length ? style.layout(project.parts, project.shell.params) : [];
    return { project, enabled, issues, pinError, style, placements };
  }, [project]);
}
