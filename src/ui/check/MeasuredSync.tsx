"use client";
import { useEffect } from "react";
import { prunedMeasured } from "@/check/measure";
import { useProject } from "@/model/store";

/** Forgets "I measured mine" for a part that has left the open design, however it left. Renders nothing. */
export function MeasuredSync() {
  const project = useProject((s) => s.project);
  useEffect(() => {
    const patch = prunedMeasured(useProject.getState().project);
    if (patch) useProject.getState().set(patch);
  }, [project]);
  return null;
}
