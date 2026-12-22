"use client";
import { useEffect } from "react";
import { useProject } from "@/model/store";
import { returnedParts } from "@/sourcing/changes";

/** A part whose "no longer in this design" note was dismissed and that is back in the design can be reported again. Renders nothing. */
export function SourcingUpkeep() {
  const project = useProject((s) => s.project);
  useEffect(() => {
    const next = project.sourcing && returnedParts(project.sourcing, project.parts);
    if (next) useProject.getState().set({ sourcing: next });
  }, [project]);
  return null;
}
