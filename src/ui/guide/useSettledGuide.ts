"use client";
import { useEffect } from "react";
import { settleChecks } from "@/commission/checks";
import { settlePosition } from "@/commission/resume";
import { settleStamps } from "@/guide/progress";
import type { GuideStep } from "@/guide/steps";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";

/** Brings the saved record of the build up to date with the design. Writes nothing once it is. */
export function useSettledGuide(project: ProjectDoc, steps: GuideStep[]): void {
  const set = useProject((s) => s.set);
  useEffect(() => {
    const stamped = settleStamps(project, steps);
    const fixed = { ...stamped, ...settleChecks({ ...project, ...stamped }, new Date().toISOString()) };
    const patch = { ...fixed, ...settlePosition({ ...project, ...fixed }, steps) };
    if (Object.keys(patch).length) set(patch);
  }, [project, steps, set]);
}
