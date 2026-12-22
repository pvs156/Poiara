"use client";
import { useMemo } from "react";
import { estimateCost } from "@/cost/estimate";
import type { CostEstimate } from "@/cost/types";
import type { ProjectDoc } from "@/model/project";
import { useInventory } from "@/stores/inventory";
import { useDerived } from "../derive";
import { modelIsCurrent, modelKey, useModel } from "../state";

/**
 * The open design's estimate: the one the Parts footer, the cost panel and the Export line all show. The build pack
 * works out the same one from the same pieces. While the model is not this design's, the print weight is unknown.
 */
export function useEstimate(): { doc: ProjectDoc; estimate: CostEstimate } {
  const { project: doc, issues } = useDerived();
  const inventory = useInventory((s) => s.data.items);
  const status = useModel((s) => s.status);
  const built = useModel((s) => s.pieces);
  const builtKey = useModel((s) => s.builtKey);
  const pieces = modelIsCurrent({ status, pieces: built, builtKey }, modelKey(doc), issues.length) ? built : null;
  return useMemo(() => ({ doc, estimate: estimateCost({ doc, inventory, pieceVolumesMm3: pieces && pieces.map((p) => p.volume) }) }), [doc, inventory, pieces]);
}
