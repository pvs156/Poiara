"use client";
import { useRef, useState } from "react";
import { useModel, pieceCountPrefix, modelIsCurrent, modelKey } from "../state";
import { useDerived } from "../derive";
import type { ProjectDoc } from "@/model/project";
import { useProject, exportProjectJson, importProjectJson } from "@/model/store";
import { buildPack, packName } from "@/export/buildPack";
import { loadFirmware, useFirmware } from "@/firmware/useFirmware";
import { bomRows } from "@/derive/selectParts";
import type { Tab } from "../state";
import type { Blocker } from "../workspace/blockers";
import { ReadinessNote, useReadiness } from "../Readiness";
import { ExportBlockers } from "../workspace/ExportBlockers";
import { Slot } from "../ext/Slot";
import { emit } from "../ext/events";
import { useChecks } from "../ext/useChecks";
import { displayName } from "@/model/designs";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { useInventory } from "@/stores/inventory";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** What a project file would replace that Undo and History can't bring back: they hold only the design. */
function lostToFile({ guide, installedAt, sourcing, costs, measured, commission, intake, sim }: ProjectDoc): string[] {
  const any = (...records: (object | undefined)[]) => records.some((r) => r && Object.keys(r).length > 0);
  const { budgetUsd, skill, tools, ownsParts, printerAccess, wifi, canSolder } = intake ?? {}; // the rest come with the design's features
  const answers = [budgetUsd, skill, tools, ownsParts, printerAccess, wifi, canSolder];
  return [
    guide.completed.length > 0 && "the ticked guide steps",
    installedAt && "the install date",
    any(commission?.checks, guide.tests) && "the results of the bot's checks",
    any(commission?.replaced) && "the parts you marked as replaced",
    any(sourcing?.lines, sourcing?.answers, sourcing?.replacing) && "what you marked as ordered, received or checked",
    any(costs) && "your prices and cost choices",
    any(measured) && "the parts you measured",
    answers.some((a) => a !== undefined && a !== "unknown") && "your answers about budget, tools and Wi-Fi",
    any(sim?.script) && "your simulation",
  ].filter((x) => typeof x === "string");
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
  const checks = useChecks();

  const download = async () => {
    setBusy("Packing…");
    try {
      // The design as it is at the press: the pack, its manifest and the event all describe this one.
      const { project: p, designs, openId } = useProject.getState();
      const design = designs.find((x) => x.id === openId) ?? designs[0];
      const at = new Date().toISOString();
      const f = await loadFirmware();
      const extra = { designName: displayName(design), checks, inventory: useInventory.getState().data.items, createdAt: at };
      save(await buildPack(p, model.pieces!, f, useModel.getState().stills, Intl.DateTimeFormat().resolvedOptions().timeZone, readiness, extra), packName(p));
      emit("pack:downloaded", { designId: design.id, revision: revisionOf(p), snapshot: designSnapshot(p), at });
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
              const lost = lostToFile(open);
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
