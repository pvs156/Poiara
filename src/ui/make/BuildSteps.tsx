"use client";
/** Building the real robot, in the conversation: one thing at a time, on the build guide's own record. */
import { useEffect, useMemo, useState } from "react";
import { NOBODY_YET } from "@/account/AccessCard";
import { checksFor, guideTicks, notChecked } from "@/commission/checks";
import { acceptRevision, revisionNote, savePosition } from "@/commission/resume";
import { otherNeeds, toolsFor } from "@/commission/tools";
import { sceneWires, type GuideStep } from "@/guide/steps";
import { pinName, sheetOf } from "@/landing/words";
import { WIRE_HEX } from "@/landing/tones";
import type { PinAssignment } from "@/model/project";
import { useProject } from "@/model/store";
import { useDerived } from "../derive";
import { Slot } from "../ext/Slot";
import { useChecks } from "../ext/useChecks";
import { Checks } from "../guide/Checks";
import { Handoff } from "../guide/Handoff";
import { ReplacedPart } from "../guide/ReplacedPart";
import { RevisionNote } from "../guide/RevisionNote";
import { useSettledGuide } from "../guide/useSettledGuide";
import { WifiPanel } from "../guide/WifiPanel";
import { TAB_LABEL, useModel } from "../state";
import { isPrint } from "../guide/look";
import { PrintStep } from "../print/PrintStep";
import { usePack } from "../steps/usePack";
import { GrowToFit } from "../steps/GrowToFit";
import { FixButton } from "../check/FixButton";
import { exportBlockers, type Blocker } from "../workspace/blockers";
import { openTab } from "../workspace/open";
import { advance, buildAt, goBack, isAlive, works } from "./build";
import { Icon } from "./icons";
import { KeepDesign } from "./KeepDesign";
import { setView } from "./view";

const nice = (pin: string) => pin.replace(/^GND.*/, "Ground").replace(/^V(CC|DD|BUS)$/, "Power").replace(/^\+$/, "Signal").replace(/_(IN|OUT)$/, "");

function Wire({ pins, at }: { pins: PinAssignment[]; at: number }) {
  const pin = pins[at];
  const color = (p: PinAssignment) => WIRE_HEX[p.color] ?? "#888888";
  return (
    <div className="mk-wire">
      <strong>
        {nice(pin.partPin)}
        <i style={{ background: color(pin) }} aria-hidden />
        {pinName(pin.boardPin).replace(/_(IN|OUT)$/, "")}
      </strong>
      <div className="mk-pegs" role="img" aria-label={`Wire ${at + 1} of ${pins.length}`}>
        {pins.map((p, i) => (
          <i key={`${p.partPin}-${p.boardPin}-${i}`} className={i < at ? "in" : undefined} style={{ color: color(p) }} />
        ))}
      </div>
    </div>
  );
}

/** The print files, with the shopping list and the wiring in the same zip. */
function Pack() {
  const { busy, ready, download } = usePack(0);
  const failed = useModel((s) => s.status === "error");
  return (
    <div className="mk-card">
      <span className="mk-swatch" aria-hidden>
        <Icon of="file" size={20} />
      </span>
      <div>
        <b>Print files</b>
        <small>{failed ? "The body couldn’t be made. Change its shape in Adjust." : ready || busy ? "Every piece, ready for your slicer" : "Still being made"}</small>
      </div>
      <button className="mk-quiet-btn" disabled={!ready || !!busy} onClick={download}>
        {busy ?? "Download"}
      </button>
    </div>
  );
}

function Kit({ step }: { step: GuideStep }) {
  const project = useProject((s) => s.project);
  const total = sheetOf(project).total;
  return (
    <>
      <p>
        About ${Math.round(total)} for {project.parts.length} parts, before shipping and plastic, in US prices. The picture shows where the main ones go.
      </p>
      <ul className="buy-list" aria-label="Where to buy">
        {step.buy?.map((b) => (
          <li key={b.name}>
            <span>{b.name}</span>
            <span className="mk-links">
              {b.links.map((l) => (
                <a key={l.url} href={l.url} target="_blank" rel="noreferrer" aria-label={`${b.name}: ${l.label}`}>
                  {l.label}
                </a>
              ))}
            </span>
            <Slot name="guide.kitRow" partId={b.partId} />
          </li>
        ))}
      </ul>
      <p className="mk-need">{NOBODY_YET}</p>
      <KeepDesign />
    </>
  );
}

/** What stops a build, each with the way to fix it. */
function Fixes({ blockers }: { blockers: Blocker[] }) {
  const issues = useDerived().issues.length;
  return (
    <>
      <h2 tabIndex={-1}>
        {blockers.length === 1 ? "One thing" : `${blockers.length} things`} to fix before you build
      </h2>
      <ul className="mk-fixes">
        {blockers.map((b) => (
          <li key={b.text}>
            <p>{b.text}</p>
            {b.tab === "bot" && issues > 0 && <GrowToFit />}
            {b.fix ? <FixButton fix={b.fix} onGo={openTab} onApplied={() => {}} /> : <button className="msg-btn" onClick={() => (b.tab === "bot" ? setView({ drawer: "adjust" }) : openTab(b.tab))}>
              {b.tab === "bot" ? "Open Adjust" : `Fix on ${TAB_LABEL[b.tab]}`}
            </button>}
          </li>
        ))}
      </ul>
    </>
  );
}

const YES: Record<string, string> = { kit: "I have the parts", prep: "It’s printed", flash: "It’s installed", wifi: "It’s online", test: "Everything works" };

export function Build({ name, onGuide }: { name: string; onGuide: () => void }) {
  const d = useDerived();
  const { project } = d;
  const set = useProject((s) => s.set);
  const { steps, index, step, operations, op, wired } = useMemo(() => buildAt(project), [project]);
  const blockers = exportBlockers(d, useChecks());
  const ticks = useMemo(() => guideTicks(project, steps, checksFor(project, steps)), [project, steps]);
  const changed = useMemo(() => revisionNote(project, steps), [project, steps]);
  const [open, setOpen] = useState(false);
  /** The checks are open again on a finished robot. */
  const [checking, setChecking] = useState(false);
  const pins = useMemo(() => sceneWires(step), [step]);
  useSettledGuide(project, steps);
  // A new step stands where the reader is looking, and the keyboard goes on from its title.
  useEffect(() => {
    const el = document.getElementById("mk-build");
    el?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    el?.querySelector("h2")?.focus({ preventScroll: true });
  }, [step.id]);

  if (isAlive(project)) {
    const left = notChecked(project);
    return (
      <li className="msg assistant mk-build" id="mk-build">
        <h2 tabIndex={-1}>{name} is alive.</h2>
        {left.length ? (
          <>
            <p>Everything you checked works. Not checked yet:</p>
            <ul className="mk-left">
              {left.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </>
        ) : (
          <p>Every check passed.</p>
        )}
        <p>Keep telling me what to change: a new message or time goes onto it over USB, and a new shape is a new print.</p>
        {checking && <Checks steps={steps} />}
        <div className="mk-replies">
          {left.length > 0 && !checking && <button onClick={() => setChecking(true)}>Check the rest</button>}
          <button onClick={onGuide}>Open the build guide</button>
        </div>
      </li>
    );
  }
  if (blockers.length)
    return (
      <li className="msg assistant mk-build" id="mk-build">
        <Fixes blockers={blockers} />
      </li>
    );

  const done = steps.filter((s) => ticks.has(s.id));
  const line = operations[op];
  const wire = wired ? line.wire : undefined;
  const last = !wired || op === operations.length - 1;
  const go = (id: string) => set(savePosition(project, steps.findIndex((s) => s.id === id), 0, steps));
  const cant = step.action === "test" && !works(project);
  return (
    <li className="msg assistant mk-build" id="mk-build">
      {done.length > 0 && (
        <>
          <button className="mk-fold" aria-expanded={open} aria-controls="mk-done" onClick={() => setOpen(!open)}>
            <Icon of="more" size={12} />
            {done.length} of {steps.length} steps done
          </button>
          {open && (
            <ul className="mk-steps" id="mk-done">
              {done.map((s) => (
                <li key={s.id}>
                  <i aria-hidden>
                    <Icon of="tick" size={14} />
                  </i>
                  <button className="linkish" onClick={() => go(s.id)}>
                    {s.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <h2 tabIndex={-1}>{step.title}</h2>
      {changed && <RevisionNote steps={changed.steps} onGo={go} onAccept={() => set(acceptRevision(project, steps))} />}
      <Slot name="guide.top" step={step} />
      {step.id === "kit" ? (
        <Kit step={step} />
      ) : wired ? (
        <>
          <p>{line.text}</p>
          {wire !== undefined && <Wire pins={pins} at={wire} />}
        </>
      ) : (
        <ol className="mk-do">
          {operations.map((o) => (
            <li key={o.text}>{o.text}</li>
          ))}
        </ol>
      )}
      {isPrint(step) && <PrintStep />}
      {/* Where printing has no step of its own, its files come with the pieces. */}
      {step.id === "prep" && !steps.some(isPrint) && <Pack />}
      {step.warning && (
        <p className="warn" role="note">
          {step.warning}
        </p>
      )}
      {(!wired || op === 0) && toolsFor(step).length + otherNeeds(step).length > 0 && <p className="mk-need">You need: {[...toolsFor(step), ...otherNeeds(step)].join(", ")}</p>}
      {step.action === "flash" && (
        <>
          <Handoff />
          <Slot name="guide.install" />
        </>
      )}
      {step.action === "wifi" && <WifiPanel />}
      {step.action === "test" && <Checks steps={steps} />}
      <div className="mk-replies">
        <button className="mk-yes" disabled={cant} onClick={() => advance()}>
          {wire !== undefined ? "It’s in" : isPrint(step) ? "It’s printed" : step.id === "prep" && steps.some(isPrint) ? "They’re ready" : (YES[step.id] ?? "Done")}
        </button>
        {!last && wire !== undefined && <button onClick={() => advance(true)}>All of these are in</button>}
        {(index > 0 || op > 0) && <button onClick={goBack}>Back</button>}
      </div>
      {cant && <p className="mk-need">Answer each check above first.</p>}
      <ReplacedPart key={step.id} step={step} />
      <button className="linkish mk-all" onClick={onGuide}>
        See all {steps.length} steps in the build guide
      </button>
    </li>
  );
}
