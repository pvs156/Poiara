"use client";
import { useEffect } from "react";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";

/** Gives an open design that has parts and no printer the browser's default one. A design's own printer is never replaced. */
export function PrinterMount() {
  const needsOne = useProject((s) => s.project.parts.length > 0 && !s.project.printer);
  const openId = useProject((s) => s.openId);
  const printer = useWorkshop((s) => s.data.printer);
  useEffect(() => {
    if (needsOne && printer) useProject.getState().set({ printer });
  }, [needsOne, openId, printer]);
  return null;
}
