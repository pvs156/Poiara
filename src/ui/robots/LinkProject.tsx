"use client";
import { useState } from "react";
import { matchesDevice } from "@/devices/installs";
import { linkDevice } from "@/devices/logic";
import type { DeviceRecord } from "@/devices/types";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";

/** A device that was installed from another browser: the person says which project it is. */
export function LinkProject({ record }: { record: DeviceRecord }) {
  const all = useProject((s) => s.designs);
  const openId = useProject((s) => s.openId);
  // The open project first: of two that match, it is the likelier one.
  const designs = all.filter((d) => d.doc.parts.length > 0).sort((a, b) => Number(b.id === openId) - Number(a.id === openId));
  const like = designs.filter((d) => matchesDevice(d.doc, record));
  const [picked, setPicked] = useState<string | null>(null);
  const id = picked ?? like[0]?.id ?? designs[0]?.id;
  const chosen = designs.find((d) => d.id === id);
  if (!chosen) return null;
  const link = () => useDevices.getState().setData((s) => ({ ...s, devices: linkDevice(s.devices, record.mac, chosen.id, displayName(chosen)) }));
  return (
    <div className="device-link">
      <label>
        Its project
        <select value={id} onChange={(e) => setPicked(e.target.value)}>
          {designs.map((d) => (
            <option key={d.id} value={d.id}>
              {displayName(d)}
            </option>
          ))}
        </select>
      </label>
      {like.some((d) => d.id === id) && <p className="note">The features, pins and rules read from the robot are the same as this project&apos;s.</p>}
      <button className="msg-btn" onClick={link}>
        Link to this project
      </button>
    </div>
  );
}
