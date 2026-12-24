"use client";
import { isBoard } from "@/catalog/roles";
import { useState } from "react";
import { getPart } from "@/catalog/parts";
import { invalidateFor } from "@/commission/invalidate";
import { replaceableParts } from "@/commission/operations";
import type { GuideStep } from "@/guide/steps";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";

const nameOf = (id: PartId) => getPart(id).name.split(" (")[0];

/** "I replaced this part": a new one in place of a broken one means its wiring and its checks are to be done again. */
export function ReplacedPart({ step }: { step: GuideStep }) {
  const project = useProject((s) => s.project);
  const [asking, setAsking] = useState<PartId | null>(null);
  const parts = replaceableParts(step).filter((id) => project.parts.some((l) => l.partId === id));
  if (!parts.length) return null;

  const replace = (id: PartId) => {
    const doc = useProject.getState().project;
    const patch = invalidateFor(doc, [id]);
    useProject.getState().set({ ...patch, commission: { ...doc.commission, ...patch.commission, replaced: { ...doc.commission?.replaced, [id]: new Date().toISOString() } } });
    setAsking(null);
  };

  return (
    <div className="gd-replaced">
      {parts.map((id) => {
        const at = project.commission?.replaced?.[id];
        if (asking === id)
          return (
            <div key={id} className="gd-ask" role="group" aria-label={`Replace the ${nameOf(id)}`}>
              <p>
                Put a new {nameOf(id)} in? Its wiring step, its checks and the Test step will need doing again.
                {isBoard(id) && " A new board also needs the software and Wi-Fi again."} Everything else stays ticked.
              </p>
              <div className="row">
                <button className="msg-btn strong" onClick={() => replace(id)}>
                  Yes, I replaced it
                </button>
                <button className="msg-btn" onClick={() => setAsking(null)}>
                  Cancel
                </button>
              </div>
            </div>
          );
        return (
          <div key={id} className="gd-replaced-row">
            <button className="linkish" onClick={() => setAsking(id)}>
              I replaced this part{parts.length > 1 ? `: ${nameOf(id)}` : ""}
            </button>
            {at && !Number.isNaN(Date.parse(at)) && <span className="small">Replaced on {new Date(at).toLocaleDateString()}.</span>}
          </div>
        );
      })}
    </div>
  );
}
