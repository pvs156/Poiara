"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Logo } from "@/landing/Logo";
import { toneOf } from "@/landing/tones";
import { useProject } from "@/model/store";
import { buildGuide, sceneWires, type GuideStep } from "@/guide/steps";
import { settleStamps, staleSteps, tick } from "@/guide/progress";
import { checksFor, guideTicks, settleChecks, testBlocked } from "@/commission/checks";
import { operationsFor } from "@/commission/operations";
import { acceptRevision, resumeIndex, revisionNote, savePosition, settlePosition } from "@/commission/resume";
import { otherNeeds, toolsFor } from "@/commission/tools";
import { Viewer, type AnimSpec } from "../Viewer";
import { useDerived } from "../derive";
import { modelKey, useModel } from "../state";
import { ReadinessNote } from "../Readiness";
import { Slot } from "../ext/Slot";
import { Checks } from "./Checks";
import { Handoff } from "./Handoff";
import { Operations } from "./Operations";
import { ReplacedPart } from "./ReplacedPart";
import { RevisionNote } from "./RevisionNote";
import { StepSelect } from "./StepSelect";
import { useNarrow } from "./useNarrow";

/** When a step's animation has ended, in ms from its start. */
const animEnd = (anim: AnimSpec[]) => Math.max(0, ...anim.map((a) => a.ms + (a.kind === "wire" && typeof a.from === "number" ? a.from : 0)));

function WifiPanel() {
  return (
    <div className="phone" aria-label="What you'll see on your phone">
      <div className="phone-row">Wi-Fi</div>
      <div className="phone-row on">Poiara-Setup…</div>
      <div className="phone-page">
        <strong>WiFiManager</strong>
        <span className="phone-btn">Configure WiFi</span>
        <small>Pick your network, type its password here, then Save.</small>
      </div>
    </div>
  );
}

export function GuidePlayer({ onExit }: { onExit: () => void }) {
  const { project, placements, style } = useDerived();
  const set = useProject((s) => s.set);
  const model = useModel();
  const steps = useMemo(() => buildGuide(project), [project]);
  const idx = resumeIndex(project, steps);
  const step: GuideStep = steps[idx];
  const narrow = useNarrow();
  const [showAll, setShowAll] = useState(false);
  const [replay, setReplay] = useState(0);
  const panelRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const p = project.shell.params;
  const tone = toneOf(p.color);
  const top = style.topZ(p);
  const checks = useMemo(() => checksFor(project, steps), [project, steps]);
  const done = useMemo(() => guideTicks(project, steps, checks), [project, steps, checks]);
  const stale = useMemo(() => staleSteps(project, steps), [project, steps]);
  const changed = useMemo(() => revisionNote(project, steps), [project, steps]);
  const flashAt = steps.findIndex((s) => s.action === "flash");
  const blocked = step.action === "test" && testBlocked(project, checks);

  // On a phone the step is shown one operation at a time, and Back and Next move through them.
  const operations = useMemo(() => operationsFor(step), [step]);
  const one = narrow && !showAll ? Math.min(project.commission?.op ?? 0, operations.length - 1) : null;
  const wires = useMemo(() => sceneWires(step), [step]);
  const wire = one === null ? undefined : operations[one].wire;
  const anim = useMemo<AnimSpec[]>(() => {
    if (one === null) return step.scene.anim;
    return wire === undefined ? step.scene.anim.filter((a) => a.kind !== "wire") : step.scene.anim.filter((a) => a.wire === wire).map((a) => ({ ...a, from: 0, ms: 900 }));
  }, [step, one, wire]);

  const go = (i: number, op = 0) => set(savePosition(project, i, op, steps));
  const toggleDone = (on: boolean) => set(tick(project, step, on));
  const back = () => {
    if (one) return go(idx, one - 1);
    go(idx - 1, one === null ? 0 : steps[idx - 1].instructions.length - 1);
  };
  const next = () => {
    if (one !== null && one < operations.length - 1) return go(idx, one + 1);
    const t = blocked ? {} : tick(project, step, true);
    set(savePosition({ ...project, ...t }, idx + 1, 0, steps));
  };
  const atEnd = idx === steps.length - 1 && (one === null || one === operations.length - 1);

  // Bring the saved record up to date with the design (none of these writes anything once it is).
  useEffect(() => {
    const stamped = settleStamps(project, steps);
    const fixed = { ...stamped, ...settleChecks({ ...project, ...stamped }, new Date().toISOString()) };
    const patch = { ...fixed, ...settlePosition({ ...project, ...fixed }, steps) };
    if (Object.keys(patch).length) set(patch);
  }, [project, steps, set]);

  // A new step starts at its top.
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [step.id, one]);

  // Keep a still of each step for the printable guide, once its animation has settled. Not while the pieces on screen
  // are still the ones from before the last edit.
  const modelReady = !!model.pieces && model.builtKey === modelKey(project);
  useEffect(() => {
    if (!modelReady || wire !== undefined) return; // with one wire picked out, the others are faint
    const t = setTimeout(() => {
      const c = canvasRef.current;
      if (!c) return;
      try {
        const url = c.toDataURL("image/png");
        useModel.getState().set({ stills: { ...useModel.getState().stills, [step.id]: url } });
      } catch {
        /* canvas not readable; the printable guide falls back to text */
      }
    }, Math.max(2600, animEnd(anim) + 600));
    return () => clearTimeout(t);
  }, [step.id, model.pieces, modelReady, wire, anim]);

  if (!project.parts.length)
    return (
      <div className="boot">
        Design your gadget first. <button onClick={onExit}>Back to design</button>
      </div>
    );

  return (
    <div className="guide">
      <header className="topbar">
        <div className="brand">
          <Logo /> <span className="crumb">Build guide</span>
        </div>
        <div className="topbar-right">
          <span className="progress-text">
            {done.size} of {steps.length} done
          </span>
          <button className="ghost" onClick={onExit}>
            Back to design
          </button>
        </div>
      </header>
      {narrow ? (
        <StepSelect steps={steps} index={idx} done={done} onGo={(i) => go(i)} />
      ) : (
        <nav className="rail" aria-label="Guide steps">
          <ol>
            {steps.map((s, i) => (
              <li key={s.id}>
                <button className={i === idx ? "rail-item active" : done.has(s.id) ? "rail-item done" : "rail-item"} onClick={() => go(i)} aria-current={i === idx ? "step" : undefined}>
                  <span className="rail-num">{done.has(s.id) ? "✓" : s.section}</span>
                  {s.title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <section className="stage guide-stage" aria-label="Step animation" style={{ "--room": tone.wall, "--room-ink": tone.ink } as CSSProperties}>
        <Viewer
          key={step.id}
          pieces={model.pieces}
          placements={placements}
          color={p.color}
          pivotZ={style.pivotZ(p)}
          size={{ width: p.width, depth: p.depth, height: p.height, top }}
          showPieces={step.scene.pieces}
          showParts={step.scene.parts}
          highlight={step.scene.highlight}
          ghost={step.scene.ghost}
          exploded={step.scene.exploded}
          nodDeg={step.scene.nodDeg}
          camera={step.scene.camera}
          wires={wires}
          focusWire={wire}
          anim={anim}
          animKey={`${step.id}-${wire ?? "all"}-${replay}`}
          onReady={(c) => (canvasRef.current = c)}
        />
        <div className="stage-tools">
          <button className="chip" onClick={() => setReplay(replay + 1)} disabled={!anim.length}>
            ▶ Replay
          </button>
          <span className="hint">Drag to rotate · scroll to zoom</span>
        </div>
        {model.status !== "ready" && <div className="model-status">Building model…</div>}
      </section>
      <main className="panel guide-panel" ref={panelRef}>
        {/* A phone has the step's number in the list above, and little room: the thing to do comes first there. */}
        {!narrow && (
          <p className="eyebrow">
            Step {idx + 1} of {steps.length}
          </p>
        )}
        {!narrow && <ReadinessNote />}
        <Slot name="guide.top" step={step} />
        <h1>{step.title}</h1>
        {changed && <RevisionNote steps={changed.steps} onGo={(id) => go(steps.findIndex((s) => s.id === id))} onAccept={() => set(acceptRevision(project, steps))} />}
        {/* The note above lists it with the other steps; a change of the software alone gets no such note. */}
        {!changed && idx !== flashAt && stale.has(steps[flashAt].id) && (
          <p className="note gd-reinstall" role="status">
            The design changed since you ticked{" "}
            <button className="linkish" onClick={() => go(flashAt)}>
              {steps[flashAt].title}
            </button>
            . Do that step again so the bot gets the new settings.
          </p>
        )}
        {/* A half-built design moved to the new screen: say so wherever the guide is picked up again. */}
        {project.screenUpgradedAt && (
          <p className="note" role="status">
            Updated to the bigger 2.4-inch screen.
          </p>
        )}
        {stale.has(step.id) && (
          <p className="note" role="status">
            This step changed since you ticked it.
          </p>
        )}
        <Operations operations={operations} one={one} showAll={showAll} onShowAll={narrow ? setShowAll : null} />
        {step.warning && (
          <p className="warn" role="note">
            ⚠ {step.warning}
          </p>
        )}
        {otherNeeds(step).length > 0 && (
          <p className="needs">
            <strong>You&apos;ll need:</strong> {otherNeeds(step).join(" · ")}
          </p>
        )}
        {toolsFor(step).length > 0 && (
          <p className="needs gd-tools">
            <strong>Tools:</strong> {toolsFor(step).join(" · ")}
          </p>
        )}
        {step.buy && step.buy.length > 0 && (
          <ul className="buy-list" aria-label="Where to buy">
            {step.buy.map((b) => (
              <li key={b.name}>
                {b.name}:{" "}
                {b.links.map((l, i) => (
                  <span key={l.url}>
                    {i > 0 && " · "}
                    <a href={l.url} target="_blank" rel="noreferrer">
                      {l.label}
                    </a>
                  </span>
                ))}
                <Slot name="guide.kitRow" partId={b.partId} />
              </li>
            ))}
          </ul>
        )}
        {/* The install panel is stream I's (src/ui/robots/InstallPanel.tsx), registered in this slot. */}
        {step.action === "flash" && <Handoff />}
        {step.action === "flash" && <Slot name="guide.install" />}
        {step.action === "wifi" && <WifiPanel />}
        {step.action === "test" && <Checks steps={steps} />}
        <ReplacedPart key={step.id} step={step} />
        {narrow && <ReadinessNote />}
        <label className="done-box">
          <input type="checkbox" checked={done.has(step.id)} disabled={blocked} onChange={(e) => toggleDone(e.target.checked)} /> Done
        </label>
        <div className="panel-nav">
          <button className="secondary" onClick={back} disabled={idx === 0 && !one}>
            Back
          </button>
          <button className="primary" onClick={next} disabled={atEnd}>
            {one !== null && one === operations.length - 1 && !atEnd ? "Next step" : "Next"}
          </button>
        </div>
      </main>
    </div>
  );
}
