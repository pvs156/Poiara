"use client";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { TopbarDialogButton } from "../ext/TopbarDialogButton";
import { RobotCard } from "./RobotCard";
import { ADD, useRobotUsb } from "./useRobotUsb";

/** "My robots": the physical bots this browser has installed or read. The dialog's body; the USB port is let go when it closes. */
export function MyRobots(_: { onClose: () => void }) {
  void _;
  const devices = useDevices((s) => s.data.devices);
  const writeError = useDevices((s) => s.writeError);
  const designs = useProject((s) => s.designs);
  const usb = useRobotUsb();
  const busy = usb.busy?.on === ADD;
  const notice = usb.notice?.on === ADD ? usb.notice : null;
  return (
    <div className="robot-list">
      <p className="note">The robots you installed or added. Saved in this browser only.</p>
      {writeError && (
        <p className="issue" role="alert">
          {writeError}
        </p>
      )}
      {!usb.supported && <p className="note">Checking or changing a robot over USB needs Chrome or Edge on a computer.</p>}
      {devices.length === 0 && (
        <div className="robot-empty">
          <p>
            <strong>No robots yet.</strong>
          </p>
          <p>Install a design from its build guide, and the robot appears here. A robot you installed from another browser can be added over USB.</p>
        </div>
      )}
      {devices.map((d) => (
        <RobotCard key={d.mac} record={d} design={designs.find((x) => x.id === d.designId) ?? null} usb={usb} />
      ))}
      <div className="robot-add">
        <button className="secondary" disabled={!usb.supported || !!usb.busy} onClick={() => void usb.add(ADD, true)}>
          Add a robot over USB
        </button>
        {busy && (
          <p className="note" role="status">
            {usb.busy?.text}
          </p>
        )}
        {notice && (
          <p className={notice.ok ? "robot-notice" : "robot-notice issue"} role={notice.ok ? "status" : "alert"}>
            {notice.text}
          </p>
        )}
      </div>
    </div>
  );
}

/** The top bar's "My robots". */
export function MyRobotsButton() {
  return <TopbarDialogButton label="My robots" Dialog={MyRobots} />;
}
