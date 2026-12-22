"use client";
import { useState } from "react";
import { getPart } from "@/catalog/parts";
import { invalidateFor } from "@/commission/invalidate";
import type { GuideStep } from "@/guide/steps";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";

/** The parts a step mounts or wires. The install, Wi-Fi and Test steps only point at parts. */
function partsOf(step: GuideStep): PartId[] {
  if (step.action) return [];
  return [...new Set([...(step.scene.highlight ?? []), ...(step.scene.highlightPins ?? []).map((x) => x.partId)])];
}
const nameOf = (id: PartId) => getPart(id).name.split(" (")[0];

/** "I replaced this part": a new one in place of a broken one means its wiring and its checks are to be done again. */
export function ReplacedPart({ step }: { step: GuideStep }) {
  const project = useProject((s) => s.project);
  const [asking, setAsking] = useState<PartId | null>(null);
  const parts = partsOf(step).filter((id) => project.parts.some((l) => l.partId === id));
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
                {id === "esp32s3-devkitc1" && " A new board also needs the software and Wi-Fi again."} Everything else stays ticked.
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
