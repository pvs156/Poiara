"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useProject } from "@/model/store";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import { canFlash, flash, FlashError } from "@/flash/flasher";
import { compileCurrent } from "@/firmware/compileClient";
import { Viewer } from "../Viewer";
import { useDerived } from "../derive";
import { useModel } from "../state";

function downloadBlob(data: BlobPart, name: string, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Make sure a compiled image exists; returns it or null with the reason recorded in the project. */
async function ensureFirmware(): Promise<Uint8Array | null> {
  const have = useModel.getState().firmwareBin;
  if (have && useProject.getState().project.firmware.status === "ok") return have;
  const fw = await compileCurrent();
  return fw.status === "ok" ? (useModel.getState().firmwareBin ?? null) : null;
}

function FlashPanel() {
  const support = canFlash();
  const fw = useProject((s) => s.project.firmware);
  const [state, setState] = useState<"idle" | "compiling" | "flashing" | "done" | "error">("idle");
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState<FlashError | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const download = async (e: React.MouseEvent) => {
    e.preventDefault();
    setState("compiling");
    const bin = await ensureFirmware();
    setState("idle");
    if (bin) downloadBlob(bin as BlobPart, "poiara.bin");
    else setNote(useProject.getState().project.firmware.log ?? "The firmware could not be compiled.");
  };

  const install = async () => {
    setErr(null);
    setNote(null);
    setState("compiling");
    const bin = await ensureFirmware();
    if (!bin) {
      setState("error");
      setNote(useProject.getState().project.firmware.log ?? "The firmware could not be compiled.");
      return;
    }
    setState("flashing");
    try {
      await flash([{ data: bin, address: 0x0 }], setPct); // replaced by installFirmware in the next commit
      setState("done");
    } catch (e) {
      setErr(e instanceof FlashError ? e : new FlashError(String(e), "Unplug the bot, plug it back in, and try again."));
      setState("error");
    }
  };

  return (
    <div className="action-panel">
      {support.ok ? (
        <>
          <button className="primary big" onClick={install} disabled={state === "compiling" || state === "flashing"}>
            {state === "compiling" ? "Preparing the software…" : state === "flashing" ? `Installing… ${pct}%` : state === "done" ? "Installed ✓ — install again" : "Install to my bot"}
          </button>
          {state === "flashing" && (
            <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${pct}%` }} />
            </div>
          )}
          {state === "done" && <p className="ok">Done. The bot is restarting — go to the next step.</p>}
          {err && (
            <p className="issue" role="alert">
              {err.hint} <small>({err.message})</small>
            </p>
          )}
        </>
      ) : (
        <p className="issue" role="alert">
          {support.reason}
        </p>
      )}
      {note && <p className="issue">{note}</p>}
      <p className="small">
        <a href="#" onClick={download}>
          Download firmware
        </a>{" "}
        {fw.status === "ok" ? "(compiled)" : "(compiles first)"} — flash it at address 0x0 with esptool if you prefer.
      </p>
    </div>
  );
}

function WifiPanel() {
  return (
    <div className="phone" aria-label="What you'll see on your phone">
      <div className="phone-row">Wi-Fi</div>
      <div className="phone-row on">Poiara-Setup</div>
      <div className="phone-page">
        <strong>WiFiManager</strong>
        <span className="phone-btn">Configure WiFi</span>
        <small>Pick your network, type its password here, then Save.</small>
      </div>
    </div>
  );
}

function TestPanel() {
  const project = useProject((s) => s.project);
  const tests = useMemo(() => testsFor(project), [project]);
  const [answers, setAnswers] = useState<Record<string, "yes" | "no">>({});
  const allYes = tests.length > 0 && tests.every((t) => answers[t.id] === "yes");
  return (
    <div className="tests">
      {tests.map((t) => (
        <div key={t.id} className="test">
          <p>{t.question}</p>
          <div className="yn">
            <button className={answers[t.id] === "yes" ? "chip on" : "chip"} onClick={() => setAnswers({ ...answers, [t.id]: "yes" })}>
              Yes
            </button>
            <button className={answers[t.id] === "no" ? "chip bad" : "chip"} onClick={() => setAnswers({ ...answers, [t.id]: "no" })}>
              No
            </button>
          </div>
          {answers[t.id] === "no" && (
            <ul className="fixes">
              {t.onNo.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {allYes && <p className="ok celebrate">Your bot works. Enjoy it on your desk!</p>}
    </div>
  );
}

export function GuidePlayer({ onExit }: { onExit: () => void }) {
  const { project, placements, style } = useDerived();
  const set = useProject((s) => s.set);
  const model = useModel();
  const steps = useMemo(() => buildGuide(project), [project]);
  const idx = Math.min(project.guide.current, steps.length - 1);
  const step: GuideStep = steps[idx];
  const [replay, setReplay] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const p = project.shell.params;
  const top = style.headBottomZ(p) + p.headHeight + (style.antennas ? 25 : 0);
  const done = new Set(project.guide.completed);

  const go = (i: number) => set({ guide: { ...project.guide, current: Math.max(0, Math.min(steps.length - 1, i)) } });
  const toggleDone = (on: boolean) => {
    const completed = on ? [...new Set([...project.guide.completed, step.id])] : project.guide.completed.filter((x) => x !== step.id);
    set({ guide: { ...project.guide, completed } });
  };

  // Keep a still of each step for the printable guide, once its animation has settled.
  useEffect(() => {
    if (!model.pieces) return;
    const t = setTimeout(() => {
      const c = canvasRef.current;
      if (!c) return;
      try {
        const url = c.toDataURL("image/png");
        useModel.getState().set({ stills: { ...useModel.getState().stills, [step.id]: url } });
      } catch {
        /* canvas not readable; the printable guide falls back to text */
      }
    }, 2600);
    return () => clearTimeout(t);
  }, [step.id, model.pieces]);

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
          <span className="logo" aria-hidden>
            ◐
          </span>
          Poiara <span className="crumb">Build guide</span>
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
      <section className="stage guide-stage" aria-label="Step animation">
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
          wires={step.scene.highlightPins}
          anim={step.scene.anim}
          animKey={`${step.id}-${replay}`}
          onReady={(c) => (canvasRef.current = c)}
        />
        <div className="stage-tools">
          <button className="chip" onClick={() => setReplay(replay + 1)} disabled={!step.scene.anim.length}>
            ▶ Replay
          </button>
          <span className="hint">Drag to rotate · scroll to zoom</span>
        </div>
        {model.status !== "ready" && <div className="model-status">Building model…</div>}
      </section>
      <main className="panel guide-panel">
        <p className="eyebrow">
          Step {idx + 1} of {steps.length}
        </p>
        <h1>{step.title}</h1>
        <ol className="instructions">
          {step.instructions.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
        {step.warning && (
          <p className="warn" role="note">
            ⚠ {step.warning}
          </p>
        )}
        <p className="needs">
          <strong>You&apos;ll need:</strong> {step.needs.join(" · ")}
        </p>
        {step.action === "flash" && <FlashPanel />}
        {step.action === "wifi" && <WifiPanel />}
        {step.action === "test" && <TestPanel />}
        <label className="done-box">
          <input type="checkbox" checked={done.has(step.id)} onChange={(e) => toggleDone(e.target.checked)} /> Done
        </label>
        <div className="panel-nav">
          <button className="secondary" onClick={() => go(idx - 1)} disabled={idx === 0}>
            Back
          </button>
          <button
            className="primary"
            onClick={() =>
              set({
                guide: {
                  completed: [...new Set([...project.guide.completed, step.id])],
                  current: Math.min(steps.length - 1, idx + 1),
                },
              })
            }
            disabled={idx === steps.length - 1}
          >
            Next
          </button>
        </div>
      </main>
    </div>
  );
}
