"use client";
import { useDerived } from "./derive";
import { exportBlockers } from "./workspace/blockers";
import { readinessOf, READINESS_COPY, READINESS_LABEL, type Readiness } from "@/model/readiness";
import { visibleTabs } from "./ext";
import { useChecks } from "./ext/useChecks";
import { useUi } from "./state";

/** The open design's readiness, from the same fit issues and export blockers the Bot and Export tabs use. A blocking
 * feasibility check is an export blocker, so it reads "Not ready". */
export function useReadiness(): Readiness {
  const d = useDerived();
  const checks = useChecks();
  return readinessOf(d.project, d.issues, exportBlockers(d, checks));
}

/** Opens the Check tab, from wherever the person is. */
export function openCheck() {
  const ui = useUi.getState();
  ui.setMode("design");
  ui.setNarrowView("bot");
  ui.setTab("check");
}

/** The badge. Once the Check tab exists it is a button that opens it; until then it is the plain label it always was. */
export function ReadinessBadge() {
  const r = useReadiness();
  const props = { className: `readiness readiness-${r}`, "aria-label": `Readiness: ${READINESS_LABEL[r]}`, title: READINESS_COPY[r], "data-testid": "readiness-badge" };
  if (!visibleTabs().includes("check")) return <span {...props}>{READINESS_LABEL[r]}</span>;
  return (
    <button type="button" {...props} className={`${props.className} readiness-button`} onClick={openCheck}>
      {READINESS_LABEL[r]}
    </button>
  );
}

export function ReadinessNote() {
  const r = useReadiness();
  return (
    <p className={`readiness-note readiness-${r}`} role="note" data-testid="readiness-note">
      {READINESS_COPY[r]}
    </p>
  );
}
