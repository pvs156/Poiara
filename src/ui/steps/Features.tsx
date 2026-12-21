"use client";
import { useState } from "react";
import { FEATURES } from "@/catalog/features";
import { FEATURE_IDS } from "@/model/ids";
import { STYLES } from "@/geometry/styles";
import { useDerived } from "../derive";
import { useGrowthNote } from "../state";
import { applyFeatures } from "./apply";

export function FeaturesStep({ embedded = false }: { embedded?: boolean }) {
  const { project, enabled, pinError } = useDerived();
  const showGrowth = useGrowthNote((s) => s.show);
  // A refused tick: the box stays as it was, and the reason shows under it.
  const [refused, setRefused] = useState<{ id: (typeof FEATURE_IDS)[number]; reasons: string[] } | null>(null);
  const toggle = (id: (typeof FEATURE_IDS)[number], on: boolean) => {
    const next = on ? [...enabled, id] : enabled.filter((x) => x !== id && !(FEATURES[x].dependsOn ?? []).includes(id));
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
          const needed = enabled.filter((x) => (FEATURES[x].dependsOn ?? []).includes(id));
          const unavailable = STYLES[project.shell.styleId].unavailable[id];
          return (
            <li key={id}>
              <label className="feature">
                <input type="checkbox" aria-label={f.name} aria-describedby={`fd-${id}`} checked={enabled.includes(id)} disabled={!!unavailable} onChange={(e) => toggle(id, e.target.checked)} />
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
            </li>
          );
        })}
      </ul>
      {project.unsupported.length > 0 && (
        <div className="unsupported">
          <h2>Not supported yet</h2>
          <p>Poiara can&apos;t build these yet, so they&apos;re left out:</p>
          <div className="chips">
            {project.unsupported.map((u) => (
              <span key={u} className="chip muted">
                {u}
              </span>
            ))}
          </div>
        </div>
      )}
      {pinError && <p role="alert" className="issue">{pinError}</p>}
    </section>
  );
}
