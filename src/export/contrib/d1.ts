/** Stream D1's files in the build pack (the paths it may write are in ./run.ts). Owner: stream D1. */
import { costCsv } from "@/cost/csv";
import { estimateCost } from "@/cost/estimate";
import { costsText } from "@/cost/report";
import type { PackContributor } from "./types";

export const pack: PackContributor = {
  files: ({ doc, inventory, pieces, designName }) => {
    const estimate = estimateCost({ doc, inventory, pieceVolumesMm3: pieces.map((p) => p.volume) });
    return [
      { path: "parts/bom.csv", data: costCsv(doc, estimate) },
      { path: "parts/COSTS.txt", data: costsText(doc, estimate, designName) },
    ];
  },
};
