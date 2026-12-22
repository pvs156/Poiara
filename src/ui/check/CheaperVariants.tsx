"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { FEATURES } from "@/catalog/features";
import { budgetState } from "@/check/budget";
import { cheaperVariants, type Variant } from "@/check/cheaper";
import { formatUsd } from "@/cost/estimate";
import type { FeatureId } from "@/model/ids";
import { isBuilt } from "@/model/built";
import { useProject } from "@/model/store";
import { checkpoint } from "@/stores/checkpoint";
import { useInventory } from "@/stores/inventory";
import { useDerived } from "../derive";
import { modelIsCurrent, modelKey, useGrowthNote, useModel } from "../state";
import { applyFeatures, deriveFor } from "../steps/apply";
import { BuiltConfirm } from "./BuiltConfirm";

const names = (ids: FeatureId[]) => ids.map((id) => FEATURES[id].name).join(", ");

function Version({ v, onApplied }: { v: Variant; onApplied: () => void }) {
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const apply = () => {
    setAsking(false);
    const { project } = useProject.getState();
    const before = project.shell;
    // Asked before the checkpoint: a refused change must leave no version in History.
    const { refusals } = deriveFor(project, v.features, before.styleId);
    setRefused(refusals);
    if (refusals.length) return;
    checkpoint("before-regeneration", `Before leaving out ${names(v.lost)}`);
    const r = applyFeatures(v.features);
    if (r.note) useGrowthNote.getState().show(r.note, before);
    onApplied();
  };
  return (
    <li className="check-version">
      <strong>About {formatUsd(v.totalCents)}</strong>
      <span>You lose: {names(v.lost)}. </span>
      <span className="check-muted">You keep: {names(v.features)}.</span>
      {asking ? (
        <BuiltConfirm onYes={apply} onNo={() => setAsking(false)} />
      ) : (
        <button className="msg-btn" aria-describedby="check-cheaper-note" onClick={() => (isBuilt(useProject.getState().project) ? setAsking(true) : apply())}>
          Use this version
        </button>
      )}
      {refused.map((m) => (
        <p key={m} role="alert" className="issue">
          {m}
        </p>
      ))}
    </li>
  );
}

/** Under the budget row, only while the design is over its budget: what could go to bring it under. */
export function CheaperVariants({ onApplied }: { onApplied: () => void }) {
  const { project, issues } = useDerived();
  const inventory = useInventory((s) => s.data.items);
  const status = useModel((s) => s.status);
  const built = useModel((s) => s.pieces);
  const builtKey = useModel((s) => s.builtKey);
  const pieces = modelIsCurrent({ status, pieces: built, builtKey }, modelKey(project), issues.length) ? built : null;
  // The same input as the f.budget row, so the two agree to the cent. The search is slow enough to feel at each key
  // typed in the budget box, so it runs after the box and the rows have been drawn.
  const input = useDeferredValue(useMemo(() => ({ doc: project, inventory, pieceVolumesMm3: pieces ? pieces.map((p) => p.volume) : null }), [project, inventory, pieces]));
  const { budget, cheaper } = useMemo(() => ({ budget: budgetState(input), cheaper: cheaperVariants(input) }), [input]);
  if (budget.kind !== "over") return null;
  const { variants, cheapest } = cheaper;
  return (
    <div className="check-cheaper" role="region" aria-labelledby="check-cheaper-title">
      <h3 id="check-cheaper-title">{variants.length ? "Cheaper versions" : "Nothing fits this budget"}</h3>
      {variants.length > 0 && (
        <ul>
          {variants.map((v) => (
            <Version key={v.features.join()} v={v} onApplied={onApplied} />
          ))}
        </ul>
      )}
      {budget.allowance.unpriced.length > 0 && <p className="note">These totals leave out what has no price yet, so they are not the full cost.</p>}
      {cheapest && (
        <p>
          The cheapest possible total is about {formatUsd(cheapest.totalCents)}
          {cheapest.lost.length ? `, with only these features: ${names(cheapest.features)}.` : ", which is this design as it is."}
        </p>
      )}
      <p className="note" id="check-cheaper-note">
        The body keeps its size: leaving features out doesn&apos;t make the print smaller.
      </p>
    </div>
  );
}
