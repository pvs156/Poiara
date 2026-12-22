"use client";
import { useMemo, useState } from "react";
import { getPart } from "@/catalog/parts";
import { SUBSTITUTES, partWord } from "@/catalog/substitutes";
import { isBuilt } from "@/model/built";
import type { ProjectDoc } from "@/model/project";
import { useProject } from "@/model/store";
import type { Substitute } from "@/model/v1/substitutes";
import { affectedPieces, piecesText } from "@/substitution/pieces";
import { unchangedSince } from "@/substitution/switchBack";
import { undoSwap } from "./substituteActions";

const WITHDRAWN = "This part is no longer on the approved list. Switch back when you can.";

/** The pieces to print for this swap: what differs from the same body with the old part in it. */
function piecesFor(doc: ProjectDoc, swap: Substitute) {
  const before = { ...doc, parts: doc.parts.map((l) => (l.partId === swap.to ? { ...l, partId: swap.from } : l)) };
  return affectedPieces(before, doc, swap.resized);
}

function Swap({ project, swap, onDone }: { project: ProjectDoc; swap: Substitute; onDone: (text: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [refusals, setRefusals] = useState<string[]>([]);
  const pieces = useMemo(() => piecesFor(project, swap), [project, swap]);
  const label = SUBSTITUTES.find((s) => s.from === swap.from && s.to === swap.to)?.label ?? WITHDRAWN;
  const changed = swap.mark !== undefined && !unchangedSince(project, swap);
  const built = isBuilt(project);
  const old = partWord(swap.from);

  const back = () => {
    const r = undoSwap(swap);
    setRefusals(r.refusals);
    setAsking(false);
    if (!r.refusals.length) onDone(`Switched back to the ${old}.${r.note ? ` ${r.note}.` : ""}`);
  };

  return (
    <div className="sub-row" role="region" aria-label={`Swapped part: ${partWord(swap.to)}`} tabIndex={-1}>
      <p>
        <strong>Using the {partWord(swap.to)}.</strong> {pieces.length > 0 && `Reprint: ${piecesText(pieces)}.`} <small>{label}</small>
        {!getPart(swap.to).power && <small>The “Draws about” line below the list leaves this part out: there is no current figure for it yet.</small>}
      </p>
      {asking ? (
        <div className="sub-ask" role="group" aria-label={`Switch back to the ${old}?`}>
          {changed && <p>You changed the design after this swap. Switching back keeps those changes and only puts the {old} back.</p>}
          {built && <p>This bot is already built. You will need to reprint these pieces and reinstall.</p>}
          <div className="src-actions">
            <button type="button" className="msg-btn strong" onClick={back}>
              {changed ? "Switch back and keep my changes" : "Switch back anyway"}
            </button>
            <button type="button" className="msg-btn" onClick={() => setAsking(false)}>
              Keep the {partWord(swap.to)}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="msg-btn" onClick={() => (changed || built ? setAsking(true) : back())}>
          Switch back
        </button>
      )}
      {refusals.map((r) => (
        <p key={r} role="alert" className="sub-refused">
          {r}
        </p>
      ))}
    </div>
  );
}

/** Above the parts list while a chosen alternative is in it: what to print again, and the way back. */
export function SubstituteRow() {
  const { project, openId, rev } = useProject();
  const [done, setDone] = useState<{ text: string; openId: string; rev: number } | null>(null);
  const swaps = (project.substitutes ?? []).filter((s) => project.parts.some((l) => l.partId === s.to));
  return (
    <>
      {done && done.openId === openId && done.rev === rev && (
        <p className="sub-done" role="status">
          {done.text}
        </p>
      )}
      {swaps.map((s) => (
        <Swap key={`${openId}-${s.from}`} project={project} swap={s} onDone={(text) => setDone({ text, openId, rev: useProject.getState().rev })} />
      ))}
    </>
  );
}
