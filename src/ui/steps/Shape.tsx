"use client";
import { useMemo, useState } from "react";
import { useProject } from "@/model/store";
import { STYLES } from "@/geometry/styles";
import { minimumsFor, roundMm } from "@/geometry/fit";
import { layoutOf } from "@/model/built";
import { STYLE_IDS } from "@/model/ids";
import type { ShellParams } from "@/model/project";
import { useDerived } from "../derive";
import { canUndoGrowth, useGrowthNote } from "../state";
import { applyStyle } from "./apply";
import { GrowToFit } from "./GrowToFit";
import { SIZE_MAX } from "@/chat/edits";

type NumKey = Exclude<keyof ShellParams, "color" | "edgeRadius">;
const SLIDERS: { key: NumKey; label: string; max: number; step: number; unit?: string }[] = [
  { key: "width", label: "Width", max: SIZE_MAX.width, step: 1 },
  { key: "depth", label: "Depth", max: SIZE_MAX.depth, step: 1 },
  { key: "height", label: "Body height", max: SIZE_MAX.height, step: 1 },
  { key: "headHeight", label: "Head height", max: SIZE_MAX.headHeight, step: 1 },
  { key: "neckGap", label: "Neck gap", max: SIZE_MAX.neckGap, step: 0.5 },
  { key: "cornerRadius", label: "Corner radius", max: SIZE_MAX.cornerRadius, step: 0.5 },
  { key: "faceScale", label: "Face size", max: SIZE_MAX.faceScale, step: 0.05, unit: "×" },
];

export function ShapeStep({ embedded = false }: { embedded?: boolean }) {
  const { project, issues } = useDerived();
  const set = useProject((s) => s.set);
  const p = project.shell.params;
  const layout = layoutOf(project);
  // What fits, by the design's layout: the same minimums the chat clamps to.
  const mins = useMemo(() => minimumsFor(project.shell.styleId, project.parts, project.shell.params, layout), [project.shell, project.parts, layout]);
  const growth = useGrowthNote((s) => s.note);
  const showGrowth = useGrowthNote((s) => s.show);
  const [bodyRefused, setBodyRefused] = useState<string[]>([]);
  // The note's Undo shows only while nothing has changed the design since it grew (re-checked on every change).
  const growthUndo = useGrowthNote((s) => s.entry);
  const undoGrowth = useGrowthNote((s) => s.undo);
  const rev = useProject((s) => s.rev);
  const openId = useProject((s) => s.openId);
  const pickBody = (id: (typeof STYLE_IDS)[number]) => {
    const before = project.shell;
    const r = applyStyle(id);
    setBodyRefused(r.refusals);
    if (r.note) showGrowth(r.note, before);
  };
  const setParam = (k: keyof ShellParams, v: number | string) => set({ shell: { ...project.shell, params: { ...p, [k]: v } } });
  return (
    <section>
      {embedded ? (
        <h3 className="drawer-h">Body</h3>
      ) : (
        <>
          <h1>Shape</h1>
          <p className="lede">Pick a style, then make it yours. Poiara keeps every part fitting inside.</p>
        </>
      )}
      <div className="styles">
        {STYLE_IDS.map((id) => (
          <button key={id} className={project.shell.styleId === id ? "style-card on" : "style-card"} onClick={() => pickBody(id)} aria-pressed={project.shell.styleId === id}>
            <strong>{STYLES[id].name}</strong>
            <small>{STYLES[id].blurb}</small>
          </button>
        ))}
      </div>
      {bodyRefused.map((m) => (
        <p key={m} role="alert" className="issue">
          {m}
        </p>
      ))}
      {growth && (
        <p role="status" className="grow-note">
          {growth}
          {canUndoGrowth(growthUndo, { rev, openId }) && (
            <>
              {" "}
              <button type="button" className="msg-btn" onClick={undoGrowth}>
                Undo
              </button>
            </>
          )}
        </p>
      )}
      {embedded && <h3 className="drawer-h">Size and colour</h3>}
      <div className="sliders">
        {SLIDERS.filter((s) => STYLES[project.shell.styleId].nods || !["headHeight", "neckGap", "faceScale"].includes(s.key)).map((s) => {
          const issue = issues.find((i) => i.param === s.key);
          const fit = mins[s.key as keyof typeof mins];
          const min = s.key === "faceScale" ? 0.6 : s.key === "cornerRadius" || s.key === "neckGap" || fit === undefined ? 0 : layout === "zones" ? fit : Math.ceil(fit);
          const shown = s.key === "faceScale" ? p[s.key] : roundMm(p[s.key]);
          return (
            <div key={s.key} className={issue ? "slider bad" : "slider"}>
              <label htmlFor={`p-${s.key}`}>{s.label}</label>
              <input type="range" aria-hidden tabIndex={-1} min={min} max={s.max} step={s.step} value={p[s.key]} onChange={(e) => setParam(s.key, +e.target.value)} />
              <span className="num">
                <input
                  id={`p-${s.key}`}
                  aria-label={s.label === "Width" ? "Width" : undefined}
                  type="number"
                  min={min}
                  max={s.max}
                  step={s.step}
                  defaultValue={shown}
                  key={`${s.key}-${p[s.key]}`}
                  onBlur={(e) => setParam(s.key, +e.target.value || p[s.key])}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
                {s.unit ?? "mm"}
              </span>
              {issue && (
                <p role="alert" className="issue">
                  {issue.message}
                </p>
              )}
            </div>
          );
        })}
        <div className="slider">
          <label htmlFor="p-color">Color</label>
          <input id="p-color" type="color" value={p.color} onChange={(e) => setParam("color", e.target.value)} />
        </div>
      </div>
      {issues
        .filter((i) => !i.param)
        .map((i) => (
          <p key={i.message} role="alert" className="issue">
            {i.message}
          </p>
        ))}
      {issues.length > 0 && <GrowToFit />}
    </section>
  );
}
