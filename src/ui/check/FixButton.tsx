"use client";
import { useState } from "react";
import { changesDesign, needsBuiltConfirm, wiresToMove } from "@/check/patch";
import type { CheckFix } from "@/feasibility/types";
import type { TabId } from "@/model/v1/tabs";
import { useProject } from "@/model/store";
import { useUi } from "../state";
import { checkpoint } from "@/stores/checkpoint";
import { BuiltConfirm } from "./BuiltConfirm";

/** A check's way out: applies its patch (asking first on a built bot), or goes to its tab. */
export function FixButton({ fix, onGo, onApplied }: { fix: CheckFix; onGo: (t: TabId) => void; onApplied: () => void }) {
  /** While asking: the wires to change on the built bot, which may be none. */
  const [asking, setAsking] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { patch, tab, label, ruleId } = fix;
  if (!patch) {
    // A fix that points here is where you already are.
    if (!tab || tab === "check") return null;
    return (
      <button
        className="msg-btn"
        onClick={() => {
          if (ruleId) useUi.getState().setJump({ to: "edit-rule", ruleId });
          onGo(tab);
        }}
      >
        {label}
      </button>
    );
  }
  const apply = (confirmed: boolean) => {
    // The design as it is at the press.
    const { project, set } = useProject.getState();
    try {
      const change = patch(project);
      if (!confirmed && needsBuiltConfirm(project, change)) return setAsking(wiresToMove(project, change));
      setAsking(null);
      setFailed(false);
      if (changesDesign(project, change)) checkpoint("before-regeneration", `Before "${label}"`);
      set(change);
      onApplied();
    } catch {
      setAsking(null);
      setFailed(true);
    }
  };
  return (
    <>
      {asking ? (
        <BuiltConfirm wires={asking} onYes={() => apply(true)} onNo={() => setAsking(null)} />
      ) : (
        <button className="msg-btn strong" onClick={() => apply(false)}>
          {label}
        </button>
      )}
      {failed && (
        <p role="alert" className="issue check-failed">
          That couldn&apos;t be done, so nothing changed. Try removing a feature first.
        </p>
      )}
    </>
  );
}
