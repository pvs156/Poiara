"use client";
import { useDerived } from "./derive";
import { exportBlockers } from "./workspace/blockers";
import { readinessOf, READINESS_COPY, READINESS_LABEL, type Readiness } from "@/model/readiness";

/** The open design's readiness, from the same fit issues and export blockers the Bot and Export tabs use. */
export function useReadiness(): Readiness {
  const d = useDerived();
  return readinessOf(d.project, d.issues, exportBlockers(d));
}

export function ReadinessBadge() {
  const r = useReadiness();
  return (
    <span className={`readiness readiness-${r}`} aria-label={`Readiness: ${READINESS_LABEL[r]}`} title={READINESS_COPY[r]} data-testid="readiness-badge">
      {READINESS_LABEL[r]}
    </span>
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
