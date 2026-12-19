"use client";
import { useMemo, useState } from "react";
import { generateFirmware } from "@/firmware/generate";
import { compileCurrent } from "@/firmware/compileClient";
import { useDerived } from "../derive";

const LABEL = {
  none: "Not compiled yet",
  "not-compiled": "Not compiled",
  failed: "Compile failed",
  ok: "Compiled — ready to install",
} as const;

export function CodeStep() {
  const { project } = useDerived();
  const [busy, setBusy] = useState(false);
  const files = useMemo(() => (project.firmware.status === "none" ? generateFirmware(project) : project.firmware.files), [project]);
  const names = Object.keys(files);
  const [open, setOpen] = useState(names[0]);
  const fw = project.firmware;
  return (
    <section>
      <h1>Code</h1>
      <p className="lede">Poiara writes the firmware from tested building blocks for your exact parts and pins, then compiles it to prove it builds.</p>
      <div className="compile-row">
        <span className={`badge status-${fw.status}`} data-testid="firmware-status">
          {LABEL[fw.status]}
        </span>
        <button className="primary" onClick={async () => { setBusy(true); try { await compileCurrent(); } finally { setBusy(false); } }} disabled={busy}>
          {busy ? "Compiling… (up to a minute)" : fw.status === "ok" ? "Compile again" : "Compile"}
        </button>
      </div>
      {fw.status !== "ok" && fw.status !== "none" && fw.log && <p className="issue" role="alert">{fw.status === "not-compiled" ? fw.log : "The compiler reported errors — see the log below."}</p>}
      {fw.log && (
        <details className="log">
          <summary>Compiler log</summary>
          <pre>{fw.log}</pre>
        </details>
      )}
      <div className="files">
        <div className="file-tabs" role="tablist">
          {names.map((n) => (
            <button key={n} role="tab" aria-selected={open === n} className={open === n ? "chip on" : "chip"} onClick={() => setOpen(n)}>
              {n.replace("poiara/", "")}
            </button>
          ))}
        </div>
        <pre className="code">{files[open] ?? files[names[0]]}</pre>
      </div>
    </section>
  );
}
