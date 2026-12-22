"use client";
import { useState } from "react";
import { changesDesign, needsBuiltConfirm } from "@/check/patch";
import type { CheckFix } from "@/feasibility/types";
import type { TabId } from "@/model/v1/tabs";
import { useProject } from "@/model/store";
import { checkpoint } from "@/stores/checkpoint";
import { BuiltConfirm } from "./BuiltConfirm";

/** A check's way out: applies its patch (asking first on a built bot), or goes to its tab. */
export function FixButton({ fix, onGo, onApplied }: { fix: CheckFix; onGo: (t: TabId) => void; onApplied: () => void }) {
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const { patch, tab, label } = fix;
  if (!patch) {
    // A fix that points here is where you already are.
    if (!tab || tab === "check") return null;
    return (
      <button className="msg-btn" onClick={() => onGo(tab)}>
        {label}
      </button>
    );
  }
  const apply = (confirmed: boolean) => {
    // The design as it is at the press.
    const { project, set } = useProject.getState();
    try {
      const change = patch(project);
      if (!confirmed && needsBuiltConfirm(project, change)) return setAsking(true);
      setAsking(false);
      setFailed(false);
      if (changesDesign(project, change)) checkpoint("before-regeneration", `Before "${label}"`);
      set(change);
      onApplied();
    } catch {
      setAsking(false);
      setFailed(true);
    }
  };
  return (
    <>
      {asking ? (
        <BuiltConfirm onYes={() => apply(true)} onNo={() => setAsking(false)} />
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
