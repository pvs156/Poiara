"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useProject } from "@/model/store";
import { buildGuide, type GuideStep } from "@/guide/steps";
import { testsFor } from "@/guide/troubleshoot";
import { shownTicks, staleSteps, tick, testAnswers, setAnswer, doneBlocked } from "@/guide/progress";
import JSZip from "jszip";
import { canFlash, FlashError } from "@/flash/flasher";
import { installFirmware, wantsDevice } from "@/firmware/install";
import { timeZoneNote } from "@/firmware/settings";
import { loadFirmware, useFirmware } from "@/firmware/useFirmware";
import { addFirmware } from "@/export/buildPack";
import { Viewer } from "../Viewer";
import { useDerived } from "../derive";
import { useModel } from "../state";
import { ReadinessNote } from "../Readiness";
import { BotLog } from "./BotLog";

function downloadBlob(data: BlobPart, name: string, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function FlashPanel() {
  const support = canFlash();
  const { state: fwState } = useFirmware();
  const [state, setState] = useState<"idle" | "flashing" | "done" | "error">("idle");
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState<FlashError | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const download = async (e: React.MouseEvent) => {
    e.preventDefault();
    const f = await loadFirmware();
    if (!f) {
      setNote("The firmware isn't available right now. Check your connection and try again.");
      return;
    }
    const zip = new JSZip();
    addFirmware(zip.folder("poiara-firmware")!, useProject.getState().project, f, Intl.DateTimeFormat().resolvedOptions().timeZone);
    downloadBlob(await zip.generateAsync({ type: "blob" }), "poiara-firmware.zip", "application/zip");
  };

  const install = async () => {
    setErr(null);
    setNote(null);
    setPct(0);
    setState("flashing");
    try {
      const { project, designs, openId } = useProject.getState();
      const id = (designs.find((d) => d.id === openId) ?? designs[0]).id; // the design `project` comes from
      const res = await installFirmware(project, setPct);
      // Built now: this design keeps its parts from here on. By id: another design may be open by the time it ends.
      useProject.getState().markInstalled(id, new Date().toISOString());
      setState("done");
      if (res.device === "none" && wantsDevice(project)) setNote("Voice needs one more step: install again while you're online.");
    } catch (e) {
      setErr(e instanceof FlashError ? e : new FlashError(String(e), "Unplug the bot, plug it back in, and try again."));
      setState("error");
    }
  };

  return (
    <div className="action-panel">
      {support.ok ? (
        <>
          <p className="small">This replaces settings changed on the bot.</p>
          {timeZoneNote(Intl.DateTimeFormat().resolvedOptions().timeZone) && <p className="issue" role="note">{timeZoneNote(Intl.DateTimeFormat().resolvedOptions().timeZone)}</p>}
          <button className="primary big" onClick={install} disabled={state === "flashing" || fwState === "missing"}>
            {state === "flashing" ? `Installing… ${pct}%` : state === "done" ? "Installed ✓ — install again" : "Install to my bot"}
          </button>
          {fwState === "missing" && <p className="issue">The firmware isn&apos;t available right now. Check your connection and reload.</p>}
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
          {/* Unmounted while installing, so the log lets go of the USB port the installer needs. */}
          {state !== "flashing" && <BotLog autoOpen={state === "done"} />}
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
        — the three firmware files, your settings and FLASH.txt with the esptool command, if you&apos;d rather install by hand.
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

function TestPanel({ steps }: { steps: GuideStep[] }) {
  const project = useProject((s) => s.project);
  const tests = useMemo(() => testsFor(project, steps), [project, steps]);
  const set = useProject((s) => s.set);
  const answers = testAnswers(project, tests);
  const allYes = tests.length > 0 && tests.every((t) => answers[t.id] === "yes");
  return (
    <div className="tests">
      {tests.map((t) => (
        <div key={t.id} className="test">
          <p>{t.question}</p>
          <div className="yn">
            <button className={answers[t.id] === "yes" ? "chip on" : "chip"} onClick={() => set(setAnswer(project, t, "yes"))}>
              Yes
            </button>
            <button className={answers[t.id] === "no" ? "chip bad" : "chip"} onClick={() => set(setAnswer(project, t, "no"))}>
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
      <BotLog />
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
  const top = style.topZ(p);
  const tests = useMemo(() => testsFor(project, steps), [project, steps]);
  const done = useMemo(() => shownTicks(project, steps, tests), [project, steps, tests]);
  const stale = useMemo(() => staleSteps(project, steps), [project, steps]);
  const testBlocked = step.action === "test" && doneBlocked(project, tests);

  const go = (i: number) => set({ guide: { ...project.guide, current: Math.max(0, Math.min(steps.length - 1, i)) } });
  const toggleDone = (on: boolean) => set(tick(project, step, on));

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
        <ReadinessNote />
        <h1>{step.title}</h1>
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
              </li>
            ))}
          </ul>
        )}
        {step.action === "flash" && <FlashPanel />}
        {step.action === "wifi" && <WifiPanel />}
        {step.action === "test" && <TestPanel steps={steps} />}
        <label className="done-box">
          <input type="checkbox" checked={done.has(step.id)} disabled={testBlocked} onChange={(e) => toggleDone(e.target.checked)} /> Done
        </label>
        <div className="panel-nav">
          <button className="secondary" onClick={() => go(idx - 1)} disabled={idx === 0}>
            Back
          </button>
          <button
            className="primary"
            onClick={() => {
              const t = testBlocked ? {} : tick(project, step, true);
              set({ guide: { ...(t.guide ?? project.guide), current: Math.min(steps.length - 1, idx + 1) } });
            }}
            disabled={idx === steps.length - 1}
          >
            Next
          </button>
        </div>
      </main>
    </div>
  );
}
