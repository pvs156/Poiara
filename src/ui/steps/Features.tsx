"use client";
import { useState } from "react";
import { FEATURES } from "@/catalog/features";
import { droppedText, EXCLUSIONS, resolveFeatures } from "@/derive/resolve";
import { FEATURE_IDS, type FeatureId } from "@/model/ids";
import { exclusionsOf } from "@/model/v1/brief";
import { useProject } from "@/model/store";
import { STYLES } from "@/geometry/styles";
import { RuledOut } from "../behavior/RuledOut";
import { useDerived } from "../derive";
import { useGrowthNote } from "../state";
import { applyFeatures } from "./apply";

/** What this feature can't be without. What only comes along by default is no reason to keep it, or to drop this one. */
const needsOf = (id: FeatureId): FeatureId[] => (FEATURES[id].dependsOn ?? []).filter((x) => !FEATURES[id].canDoWithout?.includes(x));

export function FeaturesStep({ embedded = false }: { embedded?: boolean }) {
  const { project, enabled, pinError } = useDerived();
  const excluded = exclusionsOf(project);
  const showGrowth = useGrowthNote((s) => s.show);
  // A refused tick: the box stays as it was, and the reason shows under it.
  const [refused, setRefused] = useState<{ id: FeatureId; reasons: string[] } | null>(null);
  const toggle = (id: FeatureId, on: boolean) => {
    const next = on ? [...enabled, id] : enabled.filter((x) => x !== id && !needsOf(x).includes(id));
    const before = project.shell;
    const r = applyFeatures(next);
    setRefused(r.refusals.length ? { id, reasons: r.refusals } : null);
    if (r.note) showGrowth(r.note, before);
  };
  return (
    <section>
      {embedded ? (
        <h3 className="drawer-h">Features</h3>
      ) : (
        <>
          <h1>Features</h1>
          <p className="lede">Here is what your gadget will do. Tick or untick anything.</p>
        </>
      )}
      <ul className="feature-list">
        {FEATURE_IDS.map((id) => {
          const f = FEATURES[id];
          const needed = enabled.filter((x) => needsOf(x).includes(id));
          const [dropped] = resolveFeatures([id], excluded).dropped;
          const ruledOut = !dropped ? [] : dropped.needs ? [dropped.by] : excluded.filter((x) => EXCLUSIONS[x].features.includes(id));
          const unavailable = STYLES[project.shell.styleId].unavailable[id];
          return (
            <li key={id}>
              <label className="feature">
                <input type="checkbox" aria-label={f.name} aria-describedby={`fd-${id}`} checked={enabled.includes(id)} disabled={!!unavailable || (!!dropped && !enabled.includes(id))} onChange={(e) => toggle(id, e.target.checked)} />
                <span>
                  <strong>{f.name}</strong>
                  <small id={`fd-${id}`}>{f.description}</small>
                  {unavailable && <small className="unavailable">{unavailable}</small>}
                  {needed.length > 0 && <small className="dep">Needed by {needed.map((n) => FEATURES[n].name).join(", ")}</small>}
                  {refused?.id === id &&
                    refused.reasons.map((m) => (
                      <small key={m} role="alert" className="refusal">
                        {m}
                      </small>
                    ))}
                </span>
              </label>
              {!unavailable && <RuledOut what={ruledOut} text={dropped?.needs && droppedText(dropped)} />}
            </li>
          );
        })}
      </ul>
      {project.unsupported.length > 0 && (
        <div className="unsupported">
          <h2>Not supported yet</h2>
          <p>Poiara can&apos;t build these yet, so they&apos;re left out:</p>
          <div className="chips">
            {project.unsupported.map((u, i) => (
              <span key={i} className="chip muted">
                {u}{" "}
                <button className="pr-remove" aria-label={`Remove ${u}`} title="Take it off this list" onClick={() => useProject.getState().set({ unsupported: project.unsupported.filter((_, k) => k !== i) })}>
                  ✕
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
      {pinError && <p role="alert" className="issue">{pinError}</p>}
    </section>
  );
}
