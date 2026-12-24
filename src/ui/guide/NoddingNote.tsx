"use client";
/** Above the guide's steps while the design nods: the neck can't be built yet, and one press goes on without it. */
import { NODDING_TITLE, NODDING_WHY, noddingBlocked } from "@/catalog/nodding";
import { FixButton } from "../check/FixButton";
import { useChecks } from "../ext/useChecks";
import { useDerived } from "../derive";
import { openTab } from "../workspace/open";

export function NoddingNote() {
  const { project } = useDerived();
  const fix = useChecks().find((c) => c.id === "f.assembly")?.fix;
  if (!noddingBlocked(project)) return null;
  return (
    <div className="issue" role="note">
      <p>
        <strong>{NODDING_TITLE}.</strong> {NODDING_WHY} The steps below are for the robot without nodding.
      </p>
      {fix && <FixButton fix={fix} onGo={openTab} onApplied={() => {}} />}
    </div>
  );
}
