/** The cost estimate: the contract other streams import, and nothing else. Pure. Owner: stream D1. The work is in ./compute.ts. */
import { computeEstimate } from "./compute";
import type { CostEstimate, CostInput } from "./types";

export { formatUsd } from "./money";

export function estimateCost(input: CostInput): CostEstimate {
  return computeEstimate(input);
}
