"use client";
import { useEffect, useRef, useState } from "react";
import { useProject } from "@/model/store";
import { useDerived } from "./derive";
import { STEPS, useUi, useModel } from "./state";
import { buildInWorker } from "@/geometry/client";
import { Viewer, type CameraView } from "./Viewer";
import { DescribeStep } from "./steps/Describe";
import { FeaturesStep } from "./steps/Features";
import { PartsStep } from "./steps/Parts";
import { ShapeStep } from "./steps/Shape";
import { WireStep } from "./steps/Wire";
import { CodeStep } from "./steps/Code";
import { ExportStep } from "./steps/Export";
import { GuidePlayer } from "./guide/GuidePlayer";
import { MyBots } from "./MyBots";
import { AccountButton, SyncStatus } from "@/account/AccountButton";
import { useAccountSync } from "@/account/useAccountSync";

/** Rebuild the printable model whenever the shape or parts change and the shape is valid. */
function useModelBuilder() {
  const { project, issues } = useDerived();
  const set = useModel((s) => s.set);
  const latest = useRef(0);
  const key = JSON.stringify([project.parts, project.shell]);
  useEffect(() => {
    if (!project.parts.length || issues.length) return;
    const id = ++latest.current;
    const t = setTimeout(() => {
      set({ status: "building" });
      buildInWorker(project)
        .then((pieces) => {
          if (id === latest.current) set({ pieces, status: "ready", error: undefined });
        })
        .catch((e: Error) => {
          if (id === latest.current) set({ status: "error", error: e.message });
        });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, issues.length]);
}

function canLeave(step: number, d: ReturnType<typeof useDerived>, modelReady: boolean): string | null {
  if (step === 0 && !d.project.prompt.trim()) return "Describe what you want to build.";
  if (step === 1 && d.enabled.length === 0) return "Pick at least one feature";
  if (step === 1 && d.pinError) return d.pinError;
  if (step === 3 && d.issues.length) return "Fix the shape issues first.";
  if (step === 3 && !modelReady) return "The model is still building.";
  return null;
}

export function Studio() {
  useModelBuilder();
  useAccountSync();
  const d = useDerived();
  const { step, setStep, mode, setMode } = useUi();
  const model = useModel();
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<CameraView>("iso");
  const [exploded, setExploded] = useState(0);
  const [nod, setNod] = useState(false);
  const [showParts, setShowParts] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [showBots, setShowBots] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  const onNextRef = useRef<null | (() => Promise<void> | void)>(null);

  if (!hydrated) return <div className="boot">Loading Poiara…</div>;
  if (mode === "guide") return <GuidePlayer onExit={() => setMode("design")} />;

  const block = canLeave(step, d, model.status === "ready");
  const p = d.project.shell.params;
  const top = d.style.headBottomZ(p) + p.headHeight + (d.style.antennas ? 25 : 0);
  const showViewer = step >= 2 && d.project.parts.length > 0;

  const next = async () => {
    if (onNextRef.current) {
      setBusy(true);
      try {
        await onNextRef.current();
      } finally {
        setBusy(false);
      }
    }
    setStep(Math.min(step + 1, STEPS.length - 1));
  };

  const panels = [
    <DescribeStep key="d" registerNext={(fn) => (onNextRef.current = fn)} />,
    <FeaturesStep key="f" />,
    <PartsStep key="p" />,
    <ShapeStep key="s" />,
    <WireStep key="w" />,
    <CodeStep key="c" />,
    <ExportStep key="e" onStartGuide={() => setMode("guide")} />,
  ];

  return (
    <div className="studio">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Poiara home">
          <span className="logo" aria-hidden>
            ◐
          </span>
          Poiara
        </a>
        <div className="topbar-right">
          <SyncStatus />
          <button className="ghost" onClick={() => setMode("guide")} disabled={!d.project.parts.length}>
            Build guide
          </button>
          <button className="ghost" onClick={() => setShowBots(true)}>
            My bots
          </button>
          <button
            className="ghost"
            onClick={() => {
              useProject.getState().newDesign();
              useModel.getState().set({ pieces: null, status: "idle" });
              setStep(0);
            }}
          >
            New project
          </button>
          <AccountButton />
        </div>
      </header>
      {showBots && <MyBots onClose={() => setShowBots(false)} />}
      <nav className="rail" aria-label="Steps">
        <ol>
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                className={i === step ? "rail-item active" : i < step ? "rail-item done" : "rail-item"}
                onClick={() => i <= step && setStep(i)}
                disabled={i > step}
                aria-current={i === step ? "step" : undefined}
              >
                <span className="rail-num">{i < step ? "✓" : i + 1}</span>
                {s}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <main className="panel">
        {panels[step]}
        <div className="panel-nav">
          {step > 0 && (
            <button className="secondary" onClick={() => setStep(step - 1)}>
              Back
            </button>
          )}
          {step < STEPS.length - 1 && (
            <button className="primary" onClick={next} disabled={!!block || busy} title={block ?? undefined}>
              {busy ? "Thinking…" : "Next"}
            </button>
          )}
          {block && step !== 0 && <span className="hint">{block}</span>}
        </div>
      </main>
      <section className="stage" aria-label="3D view">
        {showViewer ? (
          <>
            <Viewer
              pieces={model.pieces}
              placements={d.placements}
              color={p.color}
              pivotZ={d.style.pivotZ(p)}
              size={{ width: p.width, depth: p.depth, height: p.height, top }}
              ghost={showParts}
              showParts={showParts ? "all" : "none"}
              exploded={exploded}
              nodAnimate={nod}
              camera={view}
            />
            <div className="stage-tools">
              <div className="views" role="group" aria-label="Camera views">
                {(["front", "back", "left", "right", "top", "bottom", "iso"] as CameraView[]).map((v) => (
                  <button key={v} className={view === v ? "chip on" : "chip"} onClick={() => setView(v)}>
                    {v === "iso" ? "3D" : v[0].toUpperCase() + v.slice(1)}
                  </button>
                ))}
              </div>
              <label className="exploded">
                Exploded
                <input type="range" min={0} max={1} step={0.01} value={exploded} onChange={(e) => setExploded(+e.target.value)} />
              </label>
              <button className={showParts ? "chip on" : "chip"} onClick={() => setShowParts(!showParts)}>
                See inside
              </button>
              {d.project.parts.some((x) => x.partId === "servo-sg90") && (
                <button className={nod ? "chip on" : "chip"} onClick={() => setNod(!nod)}>
                  {nod ? "Stop nod" : "Preview nod"}
                </button>
              )}
            </div>
            <div className="model-status" data-testid="model-status">
              {d.issues.length
                ? "Fix the shape to rebuild"
                : model.status === "building" || model.status === "idle"
                  ? "Building model…"
                  : model.status === "error"
                    ? `Model error: ${model.error}`
                    : "Model ready"}
            </div>
          </>
        ) : (
          <div className="stage-empty">
            <p>Your gadget will appear here in 3D once its parts are chosen.</p>
          </div>
        )}
      </section>
    </div>
  );
}
