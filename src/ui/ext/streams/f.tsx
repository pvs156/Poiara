"use client";
/** Stream F's extensions: tab panels, top-bar items, slots, a mount and event listeners. Owner: stream F. */
import { CheckTab } from "../../check/CheckTab";
import { MeasuredSync } from "../../check/MeasuredSync";
import type { StreamExt } from "../types";

export function ReportInPack() {
  return <li>📋 Feasibility report — what passes, what fails and what is unknown</li>;
}

export const ext: StreamExt = {
  tabs: { check: CheckTab },
  slots: { "export.packList": ReportInPack },
  mount: MeasuredSync,
};
