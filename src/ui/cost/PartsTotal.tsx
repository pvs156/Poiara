"use client";
import { formatUsd } from "@/cost/estimate";
import { FULL_MEANS, REMAINING_MEANS, plusUnknown, tableGap } from "@/cost/text";
import { useEstimate } from "./useEstimate";

/** The parts table's footer: both totals, each with what it leaves out. */
export function PartsTotal() {
  const { estimate: e } = useEstimate();
  return (
    <>
      <tr className="cost-total">
        <td>
          Full replacement
          <small>{FULL_MEANS}</small>
          <small>{plusUnknown(e, "full").trim()}</small>
          <small>{tableGap(e)}</small>
        </td>
        <td />
        <td>{formatUsd(e.fullCents)}</td>
      </tr>
      <tr className="cost-total">
        <td>
          Remaining
          <small>{REMAINING_MEANS}</small>
          <small>{plusUnknown(e, "remaining").trim()}</small>
        </td>
        <td />
        <td>{formatUsd(e.remainingCents)}</td>
      </tr>
    </>
  );
}
