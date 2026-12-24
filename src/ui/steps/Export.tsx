"use client";
import { useRef, useState } from "react";
import { useModel, pieceCountPrefix, modelKey } from "../state";
import { useDerived } from "../derive";
import { recordedWith } from "@/history/recorded";
import { useProject, exportProjectJson, importProjectJson } from "@/model/store";
import { useFirmware } from "@/firmware/useFirmware";
import { bomRows } from "@/derive/selectParts";
import type { Tab } from "../state";
import type { Blocker } from "../workspace/blockers";
import { ReadinessNote } from "../Readiness";
import { StatusLines } from "../check/StatusLines";
import { useStatus } from "../check/useStatus";
import { ExportBlockers } from "../workspace/ExportBlockers";
import { Slot } from "../ext/Slot";
import { save, usePack } from "./usePack";

export function ExportStep({ onStartGuide, blockers, onGo }: { onStartGuide: () => void; blockers: Blocker[]; onGo: (t: Tab) => void }) {
  const { project, issues } = useDerived();
  const model = useModel();
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { busy, ready, download } = usePack(blockers.length);
  const { state: fwState } = useFirmware();
  const total = bomRows(project.parts, project.region ?? "US").reduce((a, r) => a + r.total, 0);
  const status = useStatus();

  return (
    <section>
      <h1>Export</h1>
      <p className="lede">Everything to print, buy, wire and flash — in one zip — plus a step-by-step guide.</p>
      <ReadinessNote />
      <ExportBlockers blockers={blockers} onGo={onGo} />
      <Slot name="export.top" />
      <ul className="pack-list">
        <li>🖨 {pieceCountPrefix(model, modelKey(project), issues.length)}printable pieces (STL + 3MF) and print settings</li>
        <li>
          🧾 Parts list with buy links — <Slot name="export.costLine" fallback={<>about ${total.toFixed(0)}</>} />
        </li>
        <li>🔌 Wiring diagram and pin table</li>
        <li>
          💾 Firmware —{" "}
          {fwState === "ready" ? <span className="ok">ready, with your bot&apos;s settings</span> : fwState === "missing" ? <span className="bad-text">not available right now</span> : "checking…"}
        </li>
        <li>📖 A printable copy of the build guide</li>
        <Slot name="export.packList" />
      </ul>
      {/* Beside the button: what is still a risk is read before the pack is made. */}
      {project.parts.length > 0 && <StatusLines status={status} />}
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
            const input = e.target;
            const f = input.files?.[0];
            if (!f) return;
            try {
              const doc = importProjectJson(await f.text());
              input.value = ""; // the same file can be chosen again
              const open = useProject.getState().project;
              const lost = recordedWith(open);
              const started = !!open.installedAt || open.guide.completed.length > 0;
              const question = `This replaces the open design${started ? " and its build progress" : ""}. Undo brings back the design, but not: ${lost.join("; ")}. To keep everything, cancel, press New project and open the file there. Go ahead?`;
              if (lost.length && !confirm(question)) return;
              useProject.getState().replace(doc);
              setMsg("Project opened.");
            } catch (err) {
              setMsg(err instanceof Error ? err.message : String(err));
            }
          }}
        />
      </div>
      {msg && <p className="note">{msg}</p>}
      <Slot name="export.bottom" />
    </section>
  );
}
