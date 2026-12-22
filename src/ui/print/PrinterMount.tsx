"use client";
import { useEffect } from "react";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";

type Now = ReturnType<typeof useProject.getState>;

/**
 * Did the open project just get its first parts here? Not when another one was opened, when the parts came from another
 * tab or the account (a write would put this browser's copy over that work), or when Undo or Redo brought them back.
 */
function firstParts(now: Now, before: Now): boolean {
  const id = now.openId;
  if (id !== before.openId || before.project.parts.length || !now.project.parts.length) return false;
  if (now.past[id]?.at(-1)?.outside !== undefined || now.future[id]?.length) return false;
  const next = before.future[id]?.at(-1);
  return !next || JSON.stringify(next.design.parts) !== JSON.stringify(now.project.parts);
}

/**
 * Copies the browser's default printer into a new project, once: with its first parts. A project that already has
 * parts never gets it, whatever is opened or changed. Nor does one whose owner named a printer Poiara doesn't know.
 */
export function PrinterMount() {
  useEffect(
    () =>
      useProject.subscribe((now, before) => {
        if (!firstParts(now, before)) return;
        // After the reply that made the parts: it says which printer the person named, and this one they didn't.
        queueMicrotask(() => {
          const { openId, project, set } = useProject.getState();
          const { printer } = useWorkshop.getState().data;
          if (printer && openId === now.openId && project.parts.length && !project.printer && !project.brief?.printerName) set({ printer });
        });
      }),
    [],
  );
  return null;
}
