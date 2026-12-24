"use client";
import { useState } from "react";
import JSZip from "jszip";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { designTimeZone } from "@/behavior/settings";
import { deviceForDesign } from "@/devices/query";
import { retryOf, type InstallTarget } from "@/devices/recovery";
import type { PendingInstall } from "@/devices/types";
import { useDevices } from "@/stores/devices";
import { canFlash } from "@/flash/flasher";
import { PICK_PORT } from "@/flash/ports";
import { timeZoneNote } from "@/firmware/settings";
import { versionText } from "@/firmware/releases";
import { loadFirmware, useFirmware } from "@/firmware/useFirmware";
import { addFirmware } from "@/export/buildPack";
import { StatusLines } from "../check/StatusLines";
import { useStatus } from "../check/useStatus";
import { useChecks } from "../ext/useChecks";
import { BotLog } from "../guide/BotLog";
import { blockingOnly } from "./blocking";
import { browserZone, downloadBlob } from "./files";
import { FirmwareNotes, InstallBlockers, InstallOutcome, InstallProgress, WhatChanges } from "./InstallParts";
import { useInstalling, useWatches } from "./installing";
import { Recovery } from "./Recovery";
import { useInstall } from "./useInstall";

/** The install step: one press writes the firmware and this design's settings to the bot over USB. */
export function InstallPanel() {
  const support = canFlash();
  const { firmware, state: fwState } = useFirmware();
  const [note, setNote] = useState<string | null>(null);
  const zone = designTimeZone(useProject((s) => s.project), browserZone());
  const openId = useProject((s) => s.openId);
  const install = useInstall(`guide:${openId}`);
  const { phase, otherMac } = install.state;
  const { on: busy, pct, run } = useInstalling();
  const { devices, pending } = useDevices((s) => s.data);
  const blocking = blockingOnly(useChecks());
  const status = useStatus();
  /** The keep box as the person set it for this design; until then, null. */
  const [chosen, setChosen] = useState<{ designId: string; keep: boolean } | null>(null);
  const own = chosen?.designId === openId ? chosen.keep : pending?.designId === openId ? (pending.keep ?? null) : null;
  const known = !!deviceForDesign(devices, openId);
  const keep = own ?? known;

  useWatches(`guide:${openId}`);

  const download = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (blocking.length) return;
    const f = await loadFirmware();
    if (!f) {
      setNote("The firmware isn't available right now. Check your connection and try again.");
      return;
    }
    const zip = new JSZip();
    const { project, designs, openId } = useProject.getState();
    const design = designs.find((d) => d.id === openId);
    addFirmware(zip.folder("poiara-firmware")!, project, f, zone, design && displayName(design));
    downloadBlob(await zip.generateAsync({ type: "blob" }), "poiara-firmware.zip", "application/zip");
  };

  /** The open design, as it is at the press. */
  const target = (): InstallTarget => {
    const { project, designs, openId: id } = useProject.getState();
    const design = designs.find((d) => d.id === id) ?? designs[0];
    // Untouched and unticked: a robot that turns out to be known still keeps its own values (the hint says so).
    return { doc: project, designId: design.id, designName: displayName(design), timeZone: designTimeZone(project, browserZone()), keep: own ?? (keep || null) };
  };
  const start = (t: InstallTarget) => {
    setNote(null);
    void install.run(t);
  };
  // In this design's own guide a retry installs the design as it is now; elsewhere, the one that was interrupted.
  // Either way only on the robot whose install broke, when it is known which one that was.
  const other = pending && pending.designId !== openId ? retryOf(pending, browserZone()) : null;
  const canRetry = !!pending && (pending.designId === openId || !!other);

  return (
    <div className="action-panel">
      {support.ok ? (
        <>
          <Recovery focus={phase === "error" && !run?.seen} onRetry={canRetry ? (p: PendingInstall) => start(p.designId === openId ? { ...target(), ...(p.mac && { mac: p.mac }) } : other!) : null} blocked={fwState === "missing" || (!other && blocking.length > 0)} />
          <p className="small">
            This replaces settings changed on the bot.{keep && " The exception is a name, time zone, blink or nod you changed on it: the box below keeps those."}
          </p>
          <WhatChanges
            keep={keep}
            onKeep={(k) => setChosen({ designId: openId, keep: k })}
            disabled={busy}
            unsure={own === null && !keep && devices.length > 0}
            unknown={!known}
          />
          {timeZoneNote(zone) && <p className="issue" role="note">{timeZoneNote(zone)}</p>}
          <StatusLines status={status} />
          <InstallBlockers checks={blocking} />
          <button className="primary big" onClick={() => start(target())} disabled={busy || fwState === "missing" || blocking.length > 0}>
            {busy ? `Installing… ${pct}%` : phase === "done" ? "Installed. Install again" : "Install to my bot"}
          </button>
          {!busy && phase !== "done" && <p className="small">{PICK_PORT}</p>}
          {fwState === "missing" && <p className="issue">The firmware isn&apos;t available right now. Check your connection and reload.</p>}
          <InstallProgress />
          <InstallOutcome install={install} done="Done. The bot is restarting. Go to the next step." />
          {otherMac && (
            <button className="secondary" onClick={() => start({ ...target(), mac: otherMac })} disabled={busy || fwState === "missing" || blocking.length > 0}>
              Install on this robot anyway
            </button>
          )}
          {/* Unmounted while installing, so the log lets go of the USB port the installer needs. */}
          {!busy && <BotLog autoOpen={phase === "done"} />}
          {firmware && (
            <details className="fw-about">
              <summary>About this firmware (version {versionText(firmware.manifest)})</summary>
              <FirmwareNotes manifest={firmware.manifest} />
            </details>
          )}
        </>
      ) : (
        <>
          <p className="issue" role="alert">
            {support.reason}
          </p>
          <StatusLines status={status} />
          <InstallBlockers checks={blocking} />
        </>
      )}
      {note && <p className="issue">{note}</p>}
      <p className="small">
        {/* It writes the same settings as the button above, so the same checks stop it. */}
        <a className={blocking.length ? "fw-off" : undefined} href={blocking.length ? undefined : "#"} role="link" aria-disabled={blocking.length ? true : undefined} onClick={download}>
          Download firmware
        </a>
        : the three firmware files, your settings and FLASH.txt with the esptool command, if you&apos;d rather install by hand.
        {blocking.length > 0 && " Off until the problems listed above are fixed."}
      </p>
    </div>
  );
}
