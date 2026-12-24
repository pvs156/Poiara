"use client";
import { useMemo } from "react";
import { runChecks } from "@/feasibility/registry";
import type { Check, CheckContext } from "@/feasibility/types";
import type { BuiltPiece } from "@/geometry/build";
import type { OpenedDesign } from "@/geometry/inside";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { useInventory } from "@/stores/inventory";
import { useDerived } from "../derive";
import { modelIsCurrent, modelKey, useModel, useOpened } from "../state";

type Inputs = { doc: CheckContext["doc"]; designName: string; inventory: CheckContext["inventory"]; pieces: BuiltPiece[] | null; opened: OpenedDesign | null; fitIssues: string[]; pinError: string | null };

/** The last result: the badge, the tabs and the Export step all ask for the same design's checks in one render. */
let last: { inputs: Inputs; checks: Check[] } | null = null;
function checksFor(inputs: Inputs): Check[] {
  const same = last && last.inputs.doc === inputs.doc && last.inputs.designName === inputs.designName && last.inputs.inventory === inputs.inventory && last.inputs.pieces === inputs.pieces && last.inputs.opened === inputs.opened;
  if (same && last) return last.checks;
  const { pieces, opened, ...rest } = inputs;
  const ctx: CheckContext = { ...rest, pieces: pieces ? pieces.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume, assembly: p.assembly })) : null, ...(opened ? { wires: { routes: opened.inside.routes, issues: opened.issues } } : {}) };
  const checks = runChecks(ctx);
  last = { inputs, checks };
  return checks;
}

/**
 * Every stream's feasibility checks for the open design. The context comes from the open design, what useDerived
 * already computes, the inventory store and the built pieces (null while the model is not this design's).
 */
export function useChecks(): Check[] {
  const d = useDerived();
  const designName = useProject((s) => {
    const open = s.designs.find((x) => x.id === s.openId);
    return open ? displayName(open) : "Untitled bot";
  });
  const inventory = useInventory((s) => s.data.items);
  const status = useModel((s) => s.status);
  const built = useModel((s) => s.pieces);
  const builtKey = useModel((s) => s.builtKey);
  const pieces = modelIsCurrent({ status, pieces: built, builtKey }, modelKey(d.project), d.issues.length) ? built : null;
  const opened = useOpened();
  return useMemo(
    () => checksFor({ doc: d.project, designName, inventory, pieces, opened, fitIssues: d.issues.map((i) => i.message), pinError: d.pinError }),
    [d, designName, inventory, pieces, opened],
  );
}
