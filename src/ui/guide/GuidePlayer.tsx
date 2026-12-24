"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Logo } from "@/landing/Logo";
import type { Stage } from "@/landing/stage/stage";
import { useProject } from "@/model/store";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { staleSteps, tick } from "@/guide/progress";
import { checksFor, guideTicks, testBlocked } from "@/commission/checks";
import { operationsFor } from "@/commission/operations";
import { acceptRevision, resumeIndex, revisionNote, savePosition } from "@/commission/resume";
import { otherNeeds, toolsFor } from "@/commission/tools";
import { Icon } from "../make/icons";
import { isAlive } from "../make/build";
import { roomOf } from "../make/room";
import { PrintStep } from "../print/PrintStep";
import { modelKey, useModel } from "../state";
import { ReadinessNote } from "../Readiness";
import { Slot } from "../ext/Slot";
import { HelpButton } from "../help/Help";
import { Checks } from "./Checks";
import { GuideStage } from "./GuideStage";
import { Handoff } from "./Handoff";
import { guideLook, isPrint, lookMs } from "./look";
import { Operations } from "./Operations";
import { ReplacedPart } from "./ReplacedPart";
import { RevisionNote } from "./RevisionNote";
import { StepSelect } from "./StepSelect";
import { useNarrow } from "./useNarrow";
import { useSettledGuide } from "./useSettledGuide";
import { WifiPanel } from "./WifiPanel";
import "./guide.css";

/** The camera has settled by then (ms). */
const SETTLED = 2600;

export function GuidePlayer({ onExit }: { onExit: () => void }) {
  const project = useProject((s) => s.project);
  const set = useProject((s) => s.set);
  const model = useModel();
  const steps = useMemo(() => buildGuide(project), [project]);
  const idx = resumeIndex(project, steps);
  const step: GuideStep = steps[idx];
  const narrow = useNarrow();
  const [showAll, setShowAll] = useState(false);
  const [replay, setReplay] = useState(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Pick<Stage, "still"> | null>(null);
  const onStage = useCallback((s: Pick<Stage, "still"> | null) => void (stageRef.current = s), []);
  const [near, setNear] = useState(false);
  const checks = useMemo(() => checksFor(project, steps), [project, steps]);
  const done = useMemo(() => guideTicks(project, steps, checks), [project, steps, checks]);
  const stale = useMemo(() => staleSteps(project, steps), [project, steps]);
  const changed = useMemo(() => revisionNote(project, steps), [project, steps]);
  const flashAt = steps.findIndex((s) => s.action === "flash");
  const blocked = step.action === "test" && testBlocked(project, checks);

  // On a phone the step is shown one operation at a time, and Back and Next move through them.
  const operations = useMemo(() => operationsFor(step), [step]);
  const one = narrow && !showAll ? Math.min(project.commission?.op ?? 0, operations.length - 1) : null;
  const wire = one === null ? undefined : operations[one].wire;
  const look = useMemo(() => guideLook(steps, idx, wire), [steps, idx, wire]);
  const moves = lookMs(look) > 0 || look.nod || look.printing;

  const go = (i: number, op = 0) => set(savePosition(project, i, op, steps));
  const toggleDone = (on: boolean) => set(tick(project, step, on));
  const back = () => {
    if (one) return go(idx, one - 1);
    go(idx - 1, one === null ? 0 : steps[idx - 1].instructions.length - 1);
  };
  const next = () => {
    if (one !== null && one < operations.length - 1) return go(idx, one + 1);
    // Only Done says a step is done: whoever reads ahead before buying anything has built nothing.
    go(idx + 1);
  };
  const atEnd = idx === steps.length - 1 && (one === null || one === operations.length - 1);

  // The kit's list has a row for each part, with how many: what is said there isn't said twice.
  const countOf = (name: string) => step.needs.find((n) => n.replace(/^\d+× /, "") === name);
  const many = (name: string) => parseInt(countOf(name) ?? "1", 10);
  const rows = new Set(step.buy?.map((b) => countOf(b.name)));
  const needs = otherNeeds(step).filter((n) => !rows.has(n));

  useSettledGuide(project, steps);

  // The button that opened the guide is gone with its page: whoever uses a keyboard or a screen reader starts at the step.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  // A new step starts at its top.
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [step.id, one]);

  // Keep a still of each step for the printable guide, once its animation has settled. Not while the pieces on screen
  // are still the ones from before the last edit.
  const modelReady = !!model.pieces && model.builtKey === modelKey(project);
  useEffect(() => {
    if (!modelReady || wire !== undefined || near) return; // with one wire picked out, the others are faint
    const t = setTimeout(() => {
      void stageRef.current?.still(roomOf(project.shell.params.color).room).then((url) => {
        // Not once the design, or the step, is another one.
        if (url && live) useModel.getState().set({ stills: { ...useModel.getState().stills, [step.id]: url } });
      });
    }, Math.max(SETTLED, lookMs(look) + 600));
    let live = true;
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [step.id, model.pieces, modelReady, wire, look, near, project.shell.params.color]);

  if (!project.parts.length)
    return (
      <div className="boot">
        Design your gadget first. <button onClick={onExit}>Back to design</button>
      </div>
    );

  return (
    <div className="guide ws">
      <header className="topbar">
        <div className="brand">
          <Logo /> <span className="crumb">Build guide</span>
        </div>
        <div className="topbar-right">
          <span className="progress-text">
            {done.size} of {steps.length} done
          </span>
          <HelpButton doing={step.action} />
          <button className="mk-quiet-btn" onClick={onExit}>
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
                  <span className="rail-num">{done.has(s.id) ? <Icon of="tick" size={14} /> : i + 1}</span>
                  {s.title}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <main className="guide-panel">
        <div className="gd-scroll" ref={panelRef}>
          {/* A phone has the step's number in the list above, and little room: the thing to do comes first there. */}
          {!narrow && (
            <p className="eyebrow" role="status">
              Step {idx + 1} of {steps.length}
              <span className="gd-said">: {step.title}</span>
            </p>
          )}
          <Slot name="guide.top" step={step} />
          <h1 ref={heading} tabIndex={-1}>
            {step.title}
          </h1>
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
              {step.warning}
            </p>
          )}
          {needs.length > 0 && (
            <p className="needs">
              <strong>{step.buy ? "Also:" : "You'll need:"}</strong> {needs.join(" · ")}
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
                  {b.name}
                  {many(b.name) > 1 && ` (${many(b.name)})`}:{" "}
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
          {isPrint(step) && <PrintStep />}
          {step.action === "wifi" && <WifiPanel />}
          {step.action === "test" && <Checks steps={steps} />}
          <ReplacedPart key={step.id} step={step} />
          <ReadinessNote />
        </div>
        <footer className="panel-nav">
          <button className="secondary" onClick={back} disabled={idx === 0 && !one}>
            Back
          </button>
          <label className="done-box">
            <input type="checkbox" checked={done.has(step.id)} disabled={blocked} onChange={(e) => toggleDone(e.target.checked)} /> Done
          </label>
          <button className="primary" onClick={next} disabled={atEnd}>
            {one !== null && one === operations.length - 1 && !atEnd ? "Next step" : "Next"}
          </button>
        </footer>
      </main>
      <section className="stage guide-stage" aria-label="Step animation">
        <GuideStage look={look} play={`${step.id}-${wire ?? "all"}-${replay}`} near={near} alive={step.action === "test" && isAlive(project)} onStage={onStage} />
        <div className="stage-tools">
          <button onClick={() => setReplay(replay + 1)} disabled={!moves}>
            Replay
          </button>
          <button aria-pressed={near} onClick={() => setNear(!near)}>
            Closer
          </button>
          <span className="hint">Drag to turn it</span>
        </div>
        {model.status !== "ready" && <div className="model-status">Building model…</div>}
      </section>
    </div>
  );
}
