"use client";
import { useMemo } from "react";
import { canFlash } from "@/flash/flasher";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { TopbarDialogButton } from "../ext/TopbarDialogButton";
import { retryOf } from "@/devices/recovery";
import { useFirmware } from "@/firmware/useFirmware";
import { useInventory } from "@/stores/inventory";
import { blockingChecks } from "./blocking";
import { browserZone } from "./files";
import { InstallBlockers, InstallOutcome, InstallProgress } from "./InstallParts";
import { useInstalling } from "./installing";
import { Recovery } from "./Recovery";
import { RobotCard } from "./RobotCard";
import { useInstall } from "./useInstall";
import { ADD, useRobotUsb } from "./useRobotUsb";

/** An install that did not finish, and its retry: the design that was being installed, on that robot only. */
function Unfinished() {
  const pending = useDevices((s) => s.data.pending);
  const inventory = useInventory((s) => s.data.items);
  const install = useInstall();
  const { phase } = install.state;
  const { state: firmware } = useFirmware();
  const running = useInstalling((s) => s.on) && phase === "running";
  const target = useMemo(() => pending && retryOf(pending, browserZone()), [pending]);
  const blocking = useMemo(() => (target ? blockingChecks(target.doc, target.designName, inventory) : []), [target, inventory]);
  if (!pending && phase === "idle") return null;
  return (
    <div className="fw-unfinished">
      <Recovery onRetry={canFlash().ok && target ? () => void install.run(target) : null} blocked={firmware === "missing" || blocking.length > 0} />
      {!running && pending && <InstallBlockers checks={blocking} />}
      {running && <p role="status">Installing…</p>}
      {running && <InstallProgress />}
      <InstallOutcome install={install} done="Done. The bot is restarting." />
    </div>
  );
}

/** "My robots": the physical bots this browser has installed or read. The dialog's body; the USB port is let go when it closes. */
export function MyRobots(_: { onClose: () => void }) {
  void _;
  const devices = useDevices((s) => s.data.devices);
  const writeError = useDevices((s) => s.writeError);
  const designs = useProject((s) => s.designs);
  const usb = useRobotUsb();
  const installing = useInstalling((s) => s.on);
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
      <Unfinished />
      {installing && <p className="note">A robot is being installed right now. The buttons below are off until it is done.</p>}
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
        <button className="secondary" disabled={!usb.supported || !!usb.busy || installing} onClick={() => void usb.add(ADD, true)}>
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
