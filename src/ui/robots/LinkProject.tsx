"use client";
import { useState } from "react";
import { differsFromProject, listOf, matchesDevice } from "@/devices/installs";
import { linkDevice } from "@/devices/logic";
import type { DeviceRecord } from "@/devices/types";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";

/** A device that was installed from another browser: the person says which project it is, and can say so again. */
export function LinkProject({ record }: { record: DeviceRecord }) {
  const all = useProject((s) => s.designs);
  const openId = useProject((s) => s.openId);
  // The open project first: of two that match, it is the likelier one.
  const designs = all.filter((d) => d.doc.parts.length > 0).sort((a, b) => Number(b.id === openId) - Number(a.id === openId));
  const like = designs.filter((d) => matchesDevice(d.doc, record));
  const [picked, setPicked] = useState<string | null>(null);
  const linked = all.find((d) => d.id === record.designId);
  // Only one that matches is chosen for the person: anything else would look like a finding.
  const id = picked ?? (like.find((d) => d === linked) ?? like[0])?.id ?? "";
  const chosen = designs.find((d) => d.id === id);
  if (!designs.length) return null;
  const wrong = [linked, chosen].filter((d, i, list) => d && list.indexOf(d) === i).map((d) => ({ name: displayName(d!), differs: differsFromProject(d!.doc, record) }));
  const link = () => chosen && useDevices.getState().setData((s) => ({ ...s, devices: linkDevice(s.devices, record.mac, chosen.id, displayName(chosen)) }));
  return (
    <div className="device-link">
      <label>
        Its project
        <select value={chosen ? id : ""} onChange={(e) => setPicked(e.target.value)}>
          {!chosen && <option value="">Choose a project</option>}
          {designs.map((d) => (
            <option key={d.id} value={d.id}>
              {displayName(d)}
            </option>
          ))}
        </select>
      </label>
      {like.some((d) => d.id === id) && <p className="note">The features, pins and rules read from the robot are the same as this project&apos;s.</p>}
      {wrong.map(({ name, differs }) => differs.length > 0 && (
        <p key={name} className="issue">
          The {listOf(differs)} read from the robot are not the ones in {name}.
        </p>
      ))}
      <button className="msg-btn" disabled={!chosen || chosen === linked} onClick={link}>
        {linked ? "Change project" : "Link to this project"}
      </button>
    </div>
  );
}
