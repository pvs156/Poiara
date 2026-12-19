"use client";
import { useRef, useState } from "react";
import { useModel } from "../state";
import { useDerived } from "../derive";
import { useProject, exportProjectJson, importProjectJson } from "@/model/store";
import { buildPack, packName } from "@/export/buildPack";
import { generateFirmware } from "@/firmware/generate";
import { compileCurrent } from "@/firmware/compileClient";
import { bomRows } from "@/derive/selectParts";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function ExportStep({ onStartGuide }: { onStartGuide: () => void }) {
  const { project, issues } = useDerived();
  const model = useModel();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const ready = model.status === "ready" && !!model.pieces && issues.length === 0;
  const fw = project.firmware;
  const total = bomRows(project.parts).reduce((a, r) => a + r.total, 0);

  const download = async () => {
    setBusy("Packing…");
    try {
      let p = useProject.getState().project;
      if (p.firmware.status === "none") {
        useProject.getState().set({ firmware: { status: "not-compiled", files: generateFirmware(p, { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }), log: "Not compiled yet." } });
        p = useProject.getState().project;
      }
      save(await buildPack(p, model.pieces!, useModel.getState().firmwareBin, useModel.getState().stills), packName(p));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section>
      <h1>Export</h1>
      <p className="lede">Everything to print, buy, wire and flash — in one zip — plus a step-by-step guide.</p>
      <ul className="pack-list">
        <li>🖨 5 printable pieces (STL + 3MF) and print settings</li>
        <li>🧾 Parts list with buy links — about ${total.toFixed(0)}</li>
        <li>🔌 Wiring diagram and pin table</li>
        <li>
          💾 Firmware —{" "}
          {fw.status === "ok" ? (
            <span className="ok">compiled</span>
          ) : (
            <>
              <span className="bad-text">not compiled</span>{" "}
              <button className="linkish" onClick={async () => { setBusy("Compiling…"); try { await compileCurrent(); } finally { setBusy(null); } }} disabled={!!busy}>
                compile now
              </button>
            </>
          )}
        </li>
        <li>📖 A printable copy of the build guide</li>
      </ul>
      <button className="primary big" disabled={!ready || !!busy} onClick={download}>
        {busy ?? "Download build pack"}
      </button>
      <button className="secondary big" onClick={onStartGuide}>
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
