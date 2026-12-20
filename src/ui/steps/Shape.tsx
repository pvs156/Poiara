"use client";
import { useProject } from "@/model/store";
import { STYLES, minimums } from "@/geometry/styles";
import { STYLE_IDS } from "@/model/ids";
import type { ShellParams } from "@/model/project";
import { useDerived } from "../derive";
import { applyStyle } from "./apply";

type NumKey = Exclude<keyof ShellParams, "color">;
const SLIDERS: { key: NumKey; label: string; max: number; step: number; unit?: string }[] = [
  { key: "width", label: "Width", max: 160, step: 1 },
  { key: "depth", label: "Depth", max: 160, step: 1 },
  { key: "height", label: "Body height", max: 120, step: 1 },
  { key: "headHeight", label: "Head height", max: 120, step: 1 },
  { key: "neckGap", label: "Neck gap", max: 40, step: 0.5 },
  { key: "cornerRadius", label: "Corner radius", max: 40, step: 0.5 },
  { key: "faceScale", label: "Face size", max: 1.8, step: 0.05, unit: "×" },
];

export function ShapeStep() {
  const { project, issues } = useDerived();
  const set = useProject((s) => s.set);
  const p = project.shell.params;
  const mins = minimums(project.shell.styleId, project.parts, p.cornerRadius);
  const setParam = (k: keyof ShellParams, v: number | string) => set({ shell: { ...project.shell, params: { ...p, [k]: v } } });
  return (
    <section>
      <h1>Shape</h1>
      <p className="lede">Pick a style, then make it yours. Poiara keeps every part fitting inside.</p>
      <div className="styles">
        {STYLE_IDS.map((id) => (
          <button key={id} className={project.shell.styleId === id ? "style-card on" : "style-card"} onClick={() => applyStyle(id)} aria-pressed={project.shell.styleId === id}>
            <strong>{STYLES[id].name}</strong>
            <small>{STYLES[id].blurb}</small>
          </button>
        ))}
      </div>
      <div className="sliders">
        {SLIDERS.filter((s) => STYLES[project.shell.styleId].nods || !["headHeight", "neckGap", "faceScale"].includes(s.key)).map((s) => {
          const issue = issues.find((i) => i.param === s.key);
          const min = s.key === "faceScale" ? 0.6 : s.key === "cornerRadius" ? 0 : s.key === "neckGap" ? 0 : Math.floor((mins[s.key as keyof typeof mins] ?? 10) * 0.5);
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
                  defaultValue={p[s.key]}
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
    </section>
  );
}
