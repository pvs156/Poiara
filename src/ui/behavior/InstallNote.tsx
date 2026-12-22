"use client";
/** On the guide's install step: the rules this bot can't run, because installing now would leave them out. */
import { useMemo } from "react";
import { validateBehavior } from "@/behavior/validate";
import type { GuideStep } from "@/guide/steps";
import { useProject } from "@/model/store";
import { useUi } from "../state";

export function InstallNote({ step }: { step: GuideStep }) {
  const doc = useProject((s) => s.project);
  const errors = useMemo(() => validateBehavior(doc).filter((i) => i.severity === "error"), [doc]);
  if (step.id !== "flash" || !errors.length) return null;
  const position = (id: string | null) => (doc.behavior?.rules.findIndex((r) => r.id === id) ?? -1) + 1;
  return (
    <div className="beh-install" role="alert">
      <strong>Fix the behavior rules before you install.</strong>
      <ul>
        {errors.map((e) => (
          <li key={`${e.ruleId}${e.message}`}>
            {position(e.ruleId) > 0 && `Rule ${position(e.ruleId)}: `}
            {e.message}
          </li>
        ))}
      </ul>
      <button
        className="msg-btn"
        onClick={() => {
          useUi.getState().setTab("behavior");
          useUi.getState().setMode("design");
        }}
      >
        Open Behavior
      </button>
    </div>
  );
}

/** One line in the Export tab's list of what the pack holds, when it holds the rules. */
export function PackLine() {
  const has = useProject((s) => !!(s.project.behavior?.rules.length || s.project.behavior?.quietHours));
  return has ? <li>⏰ Your behavior rules in plain words</li> : null;
}
