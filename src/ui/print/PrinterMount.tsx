"use client";
import { useEffect } from "react";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";

/**
 * Gives an open design that has parts and no printer the browser's default one. A design's own printer is never replaced.
 * A design that is saved to the account and unedited here is left alone until its first real edit: any write marks it as
 * edited, and the next save would then put this browser's copy over a newer one made on another computer.
 */
export function PrinterMount() {
  const needsOne = useProject((s) => {
    if (!s.project.parts.length || s.project.printer) return false;
    const open = s.designs.find((d) => d.id === s.openId);
    return !!open && (open.dirty || open.baseUpdatedAt === null);
  });
  const openId = useProject((s) => s.openId);
  const printer = useWorkshop((s) => s.data.printer);
  useEffect(() => {
    if (needsOne && printer) useProject.getState().set({ printer });
  }, [needsOne, openId, printer]);
  return null;
}
