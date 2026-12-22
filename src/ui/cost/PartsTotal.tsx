"use client";
import { formatUsd } from "@/cost/estimate";
import { FULL_MEANS, REMAINING_MEANS, plusUnknown } from "@/cost/text";
import { useEstimate } from "./useEstimate";

/** The parts table's footer: both totals, each with what it leaves out. */
export function PartsTotal() {
  const { estimate: e } = useEstimate();
  return (
    <>
      <tr className="cost-total">
        <td>
          Full replacement
          <small>
            {FULL_MEANS}
            {plusUnknown(e, "full")}
          </small>
        </td>
        <td />
        <td>{formatUsd(e.fullCents)}</td>
      </tr>
      <tr className="cost-total">
        <td>
          Remaining
          <small>
            {REMAINING_MEANS}
            {plusUnknown(e, "remaining")}
          </small>
        </td>
        <td />
        <td>{formatUsd(e.remainingCents)}</td>
      </tr>
    </>
  );
}
