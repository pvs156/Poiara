"use client";
import { useMemo } from "react";
import type { PrinterProfile } from "@/model/v1/printer";
import { useProject } from "@/model/store";
import { useWorkshop } from "@/stores/workshop";
import { printPrep, type Prep } from "@/print/prep";
import { useDerived } from "../derive";
import { modelIsCurrent, modelKey, useModel } from "../state";

/** Records the printer: the browser's default, and the open design's own once it has something to print. Not a design change. */
export function choosePrinter(printer: PrinterProfile): void {
  useWorkshop.getState().setData({ printer });
  const { project, set } = useProject.getState();
  if (project.parts.length) set({ printer });
}

/** The printer picked for the open design (or, while it has no parts, for new designs). Null: none picked yet. */
export function usePickedPrinter(): PrinterProfile | null {
  const project = useProject((s) => s.project);
  const fallback = useWorkshop((s) => s.data.printer);
  return project.printer ?? (project.parts.length ? null : fallback);
}

/** What printing the open design takes, or why that isn't known: no parts, a shape that doesn't fit, a model still building or broken. */
export function usePrep(): { prep: Prep } | { prep: null; why: "no-parts" | "no-fit" | "building" | "error" } {
  const { project, issues } = useDerived();
  const status = useModel((s) => s.status);
  const pieces = useModel((s) => s.pieces);
  const builtKey = useModel((s) => s.builtKey);
  const current = modelIsCurrent({ status, pieces, builtKey }, modelKey(project), issues.length);
  const prep = useMemo(
    () => (current && pieces ? printPrep(project, pieces.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume }))) : null),
    [current, pieces, project],
  );
  if (prep) return { prep };
  return { prep: null, why: !project.parts.length ? "no-parts" : issues.length ? "no-fit" : status === "error" ? "error" : "building" };
}
