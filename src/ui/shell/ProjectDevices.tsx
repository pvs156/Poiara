"use client";
import { useMemo } from "react";
import { suffixOf } from "@/devices/logic";
import { installsOf } from "@/devices/installs";
import type { LocalDesign } from "@/model/designs";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { browserZone, when } from "../robots/files";
import { setRobotsOpen, useUnfinished } from "../robots/installing";

const useInstalls = (design: LocalDesign | undefined) => {
  const devices = useDevices((s) => s.data.devices);
  const unfinished = useUnfinished();
  return useMemo(() => (design ? installsOf(design, devices, browserZone(), unfinished) : []), [design, devices, unfinished]);
};

/** In Projects: each device this project is on, with the exact revision when it is known. */
export function InstalledOn({ design }: { design: LocalDesign }) {
  const installs = useInstalls(design);
  return installs.map(({ record, state, revision, at, summary }) => (
    <p key={record.mac} className="device-line">
      {record.installed ? "On" : "Linked to"} {record.nickname} ({suffixOf(record.mac)}){revision && at && <>: revision <code>{revision}</code>, installed {when(at)}</>}. <strong>{summary}.</strong>
      {state === "unfinished" && " Open Devices to retry."}
    </p>
  ));
}

/** Over the Behavior and Export tabs: what the open project has that its devices don't. Nothing while it is on none. */
export function DeviceNote() {
  const design = useProject((s) => s.designs.find((d) => d.id === s.openId));
  const installs = useInstalls(design);
  if (!installs.length) return null;
  return (
    <div className="device-note" role="group" aria-label="Devices with this project">
      {installs.map(({ record, revision, changes, hardwareSame, summary }) => (
        <div key={record.mac}>
          <p>
            <strong>
              {record.nickname} ({suffixOf(record.mac)}): {summary}.
            </strong>{" "}
            {revision && <>It has revision <code>{revision}</code>.</>}
          </p>
          {changes.length > 0 && (
            <ul className="robot-changes">
              {changes.map((c) => (
                <li key={c.field}>
                  {c.label}: {c.from} → {c.to}
                </li>
              ))}
            </ul>
          )}
          {changes.length > 0 && hardwareSame && <p className="note">Parts, wiring and body stay the same.</p>}
        </div>
      ))}
      <div className="row">
        <button className="msg-btn" onClick={() => setRobotsOpen(true)}>
          {installs.some((i) => i.state === "unfinished") ? "Retry in Devices" : installs.some((i) => i.changes.length > 0) ? "Review and update in Devices" : "Open Devices"}
        </button>
      </div>
      <p className="note">Which revision is on which device is remembered in this browser only.</p>
    </div>
  );
}
