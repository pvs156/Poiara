"use client";
import { useMemo } from "react";
import { canFlash } from "@/flash/flasher";
import { useAccount } from "@/account/useAccount";
import { useProject } from "@/model/store";
import { useDevices } from "@/stores/devices";
import { retryOf } from "@/devices/recovery";
import { useFirmware } from "@/firmware/useFirmware";
import { useInventory } from "@/stores/inventory";
import { blockingChecks } from "./blocking";
import { browserZone } from "./files";
import { InstallBlockers, InstallOutcome, InstallProgress } from "./InstallParts";
import { clearRun, isNews, setRobotsOpen, START, useInstalling } from "./installing";
import { Elsewhere, Recovery } from "./Recovery";
import { RobotCard } from "./RobotCard";
import { useInstall } from "./useInstall";
import { ADD, useRobotUsb } from "./useRobotUsb";

/**
 * An install that did not finish, with its retry: the design that was being installed, on that robot only. Also how
 * an install started here or in the guide goes, when nobody has seen that yet. One started from a card shows there.
 */
function Unfinished() {
  const { pending, devices } = useDevices((s) => s.data);
  const inventory = useInventory((s) => s.data.items);
  const retry = useInstall("retry");
  const run = useInstalling((s) => s.run);
  const { state: firmware } = useFirmware();
  const target = useMemo(() => pending && retryOf(pending, browserZone()), [pending]);
  const blocking = useMemo(() => (target ? blockingChecks(target.doc, target.designName, inventory) : []), [target, inventory]);
  const mine = isNews(run) && !run.key.startsWith("card:") ? run : null;
  // The card it was started from has the steps, in the panel that is open there.
  const onCard = isNews(run) && run.phase === "error" && devices.some((d) => run.key === `card:${d.mac}` && (!pending?.mac || pending.mac === d.mac));
  if (!mine && (!pending || onCard)) return null;
  const running = mine?.phase === "running";
  return (
    <div className="fw-unfinished">
      {!onCard && <Recovery onRetry={canFlash().ok && target ? () => void retry.run(target) : null} blocked={firmware === "missing" || blocking.length > 0} />}
      {!running && pending && <InstallBlockers checks={blocking} stored />}
      {running && <p role="status">Installing…</p>}
      {running && <InstallProgress />}
      <InstallOutcome install={{ state: mine ?? START, ask: retry.ask }} done="Done. The bot is restarting." />
      {mine && !running && (
        <div className="row">
          <button className="ghost" onClick={() => clearRun(mine.key)}>
            Hide this result
          </button>
        </div>
      )}
    </div>
  );
}

/** "Devices": the physical bots this browser has installed or read. The dialog's body; the USB port is let go when it closes. */
export function MyRobots(_: { onClose: () => void }) {
  void _;
  const devices = useDevices((s) => s.data.devices);
  const writeError = useDevices((s) => s.writeError);
  const designs = useProject((s) => s.designs);
  const signedIn = useAccount((s) => s.status === "signedIn");
  const usb = useRobotUsb();
  const { on: installing, run, pct } = useInstalling();
  const busy = usb.busy?.on === ADD;
  const notice = usb.notice?.on === ADD ? usb.notice : null;
  return (
    <div className="robot-list">
      <p className="note">The robots you installed or added. Saved in this browser only{signedIn ? ": your account keeps your projects, not this list" : ""}.</p>
      {writeError && (
        <p className="issue" role="alert">
          {writeError}
        </p>
      )}
      <Unfinished />
      {installing && <p className="note">{run?.name ?? "A robot"} is being installed right now ({pct}%). Keep it plugged in. The buttons below are off until it is done.</p>}
      {!usb.supported && <p className="note">Checking or changing a robot over USB needs Chrome or Edge on a computer.</p>}
      {devices.length === 0 && (
        <div className="robot-empty">
          <p>
            <strong>No devices yet.</strong>
          </p>
          <p>Install a design from its build guide, and the robot appears here. A robot you installed from another browser can be added over USB.</p>
          <p>Looking for a design you saved? Those are under Projects.</p>
        </div>
      )}
      {devices.map((d) => (
        <RobotCard key={d.mac} record={d} design={designs.find((x) => x.id === d.designId) ?? null} usb={usb} />
      ))}
      <Elsewhere />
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

/** The top bar's "Devices". While an install runs it says so. The dialog itself is in InstallMount, so the guide can open it too. */
export function MyRobotsButton() {
  const { on, pct } = useInstalling();
  return (
    <button className="ghost" onClick={() => setRobotsOpen(true)}>
      {on ? `Devices: installing ${pct}%` : "Devices"}
    </button>
  );
}
