"use client";
import { useRef, useState } from "react";
import { useModel, pieceCountPrefix, modelIsCurrent, modelKey } from "../state";
import { useDerived } from "../derive";
import { useProject, exportProjectJson, importProjectJson } from "@/model/store";
import { buildPack, packName } from "@/export/buildPack";
import { loadFirmware, useFirmware } from "@/firmware/useFirmware";
import { bomRows } from "@/derive/selectParts";
import type { Tab } from "../state";
import type { Blocker } from "../workspace/blockers";
import { ReadinessNote, useReadiness } from "../Readiness";
import { ExportBlockers } from "../workspace/ExportBlockers";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function ExportStep({ onStartGuide, blockers, onGo }: { onStartGuide: () => void; blockers: Blocker[]; onGo: (t: Tab) => void }) {
  const { project, issues } = useDerived();
  const model = useModel();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const current = modelIsCurrent(model, modelKey(project), issues.length);
  const ready = current && blockers.length === 0;
  const readiness = useReadiness();
  const { state: fwState } = useFirmware();
  const total = bomRows(project.parts, project.region ?? "US").reduce((a, r) => a + r.total, 0);

  const download = async () => {
    setBusy("Packing…");
    try {
      const p = useProject.getState().project;
      const f = await loadFirmware();
      save(await buildPack(p, model.pieces!, f, useModel.getState().stills, Intl.DateTimeFormat().resolvedOptions().timeZone, readiness), packName(p));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section>
      <h1>Export</h1>
      <p className="lede">Everything to print, buy, wire and flash — in one zip — plus a step-by-step guide.</p>
      <ReadinessNote />
      <ExportBlockers blockers={blockers} onGo={onGo} />
      <ul className="pack-list">
        <li>🖨 {pieceCountPrefix(model, modelKey(project), issues.length)}printable pieces (STL + 3MF) and print settings</li>
        <li>🧾 Parts list with buy links — about ${total.toFixed(0)}</li>
        <li>🔌 Wiring diagram and pin table</li>
        <li>
          💾 Firmware —{" "}
          {fwState === "ready" ? <span className="ok">ready, with your bot&apos;s settings</span> : fwState === "missing" ? <span className="bad-text">not available right now</span> : "checking…"}
        </li>
        <li>📖 A printable copy of the build guide</li>
      </ul>
      <button className="primary big" disabled={!ready || !!busy} onClick={download}>
        {busy ?? "Download build pack"}
      </button>
      {!blockers.length && model.status !== "ready" && <p className="note">The model is still building…</p>}
      <button className="secondary big" onClick={onStartGuide} disabled={!project.parts.length}>
        Start the build guide
      </button>
      <h2>Project file</h2>
      <div className="row">
        <button className="secondary" onClick={() => save(new Blob([exportProjectJson(project)], { type: "application/json" }), "my-bot.poiara.json")}>
          Save project file
        </button>
        <button className="secondary" onClick={() => file.current?.click()}>
          Open project file
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              useProject.getState().replace(importProjectJson(await f.text()));
              setMsg("Project opened.");
            } catch (err) {
              setMsg(err instanceof Error ? err.message : String(err));
            }
          }}
        />
      </div>
      {msg && <p className="note">{msg}</p>}
    </section>
  );
}
