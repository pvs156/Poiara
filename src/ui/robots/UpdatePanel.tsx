"use client";
import { useMemo, useState } from "react";
import { installedVersion, suffixOf } from "@/devices/logic";
import { stateOf, type ProjectInstall } from "@/devices/installs";
import { currentOf, earlierOf, reinstallOf, retryOf } from "@/devices/recovery";
import type { DeviceRecord } from "@/devices/types";
import { checkCompatibility, chipFamily } from "@/firmware/compat";
import { versionText } from "@/firmware/releases";
import { useFirmware } from "@/firmware/useFirmware";
import type { LocalDesign } from "@/model/designs";
import { useDevices } from "@/stores/devices";
import { useInventory } from "@/stores/inventory";
import { blockingChecks } from "./blocking";
import { browserZone } from "./files";
import { FirmwareNotes, InstallBlockers, InstallOutcome, InstallProgress, WhatChanges } from "./InstallParts";
import { useInstalling } from "./installing";
import { Recovery } from "./Recovery";
import { ChoiceNote, UpdateChoice, type Choice, type Targets } from "./UpdateChoice";
import { useInstall } from "./useInstall";
import type { Look, RobotUsb } from "./useRobotUsb";

/**
 * "Update or reinstall" on a robot's card: what is plugged in, what it runs, what would be installed, and only then a
 * Confirm. Every choice has the parts, wiring and body the robot already has, so nothing needs to be rewired. `look` is what the robot
 * answered when the panel opened: null while that is unknown.
 */
type Props = { record: DeviceRecord; design: LocalDesign | null; install: ProjectInstall | null; first: Choice; usb: RobotUsb; look: Look | null; onLook: () => void; onClose: () => void };
export function UpdatePanel({ record, design, install: has, first, usb, look, onLook, onClose }: Props) {
  const { firmware, state: fwState } = useFirmware();
  const install = useInstall(`card:${record.mac}`);
  const { phase } = install.state;
  const { on: busy, pct } = useInstalling();
  const inventory = useInventory((s) => s.data.items);
  const [keep, setKeep] = useState(true);
  const pending = useDevices((s) => s.data.pending);
  const state = stateOf(record, busy ? null : pending);
  /** The write broke: the steps and Retry come here, where the builder is looking, in place of Confirm. */
  const broke = phase === "error" && pending && (!pending.mac || pending.mac === record.mac) ? pending : null;
  const [wanted, setWanted] = useState<Choice>(first);
  const targets = useMemo<Targets>(() => {
    const zone = browserZone();
    return { current: design && currentOf(design, record, zone), again: reinstallOf(record, zone), earlier: earlierOf(record, zone) };
  }, [design, record]);
  // The project can change while the panel is open: a choice that is gone falls back to what the device has.
  const choice: Choice = targets[wanted] ? wanted : "again";
  const target = useMemo(() => (broke ? retryOf(broke, browserZone()) : null) ?? targets[choice], [broke, targets, choice]);
  const blocking = useMemo(() => (target ? blockingChecks(target.doc, target.designName, inventory) : []), [target, inventory]);

  if (!target)
    return (
      <div className="fw-panel">
        <p>This page doesn&apos;t know which design this robot has, so it can&apos;t install it again from here. Open its design and use Install the software in the build guide.</p>
        <button className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
    );

  const manifest = firmware?.manifest;
  const fits = manifest && look?.answered ? checkCompatibility(manifest, { chip: look.chip, flashBytes: null, settingsFormatOnBot: look.settingsFormat }) : null;
  const refused = fits && !fits.ok ? fits.reason : null;
  const same = !!manifest && look?.answered && look.fw === manifest.version;

  return (
    <div className="fw-panel" role="group" aria-label={`Update or reinstall ${record.nickname}`}>
      {phase !== "done" && phase !== "running" && !broke && (
        <>
          {fwState === "missing" && <p className="issue">The firmware isn&apos;t available right now. Check your connection and reload.</p>}
          {look && (
            <>
              {!look.answered && <p className="note">{look.why} You can still install: that also repairs a robot that no longer starts.</p>}
              <dl className="robot-facts">
                <dt>Board</dt>
                <dd>{look.answered && chipFamily(look.chip) ? `${chipFamily(look.chip)} (${suffixOf(record.mac)})` : "not identified yet. It is checked before anything is written."}</dd>
                <dt>On the robot</dt>
                <dd>{state === "unfinished" && !look.answered ? "not known: the last install did not finish" : installedVersion(record, look.answered ? look.fw : null)}</dd>
                <dt>Available</dt>
                <dd>{manifest ? versionText(manifest) : fwState === "loading" ? "loading…" : "not available right now"}</dd>
              </dl>
              {same && <p className="note">The robot already has this version. {choice === "again" ? "Installing it again puts the same firmware and design back." : "Only the design changes."}</p>}
              {manifest && <FirmwareNotes manifest={manifest} />}
              {refused ? (
                <p className="issue" role="alert">
                  {refused}
                </p>
              ) : (
                <>
                  <UpdateChoice record={record} state={state} install={has} targets={targets} choice={choice} onChoose={setWanted} />
                  <WhatChanges keep={keep} onKeep={setKeep} />
                  <ChoiceNote choice={choice} name={target.designName} state={state} />
                  <InstallBlockers checks={blocking} stored />
                </>
              )}
            </>
          )}
          <div className="row">
            {look && !refused && (
              <button className="primary" disabled={!manifest || blocking.length > 0 || !!usb.busy || busy} onClick={() => void install.run({ ...target, keep, version: manifest?.version })}>
                Confirm and install
              </button>
            )}
            {(!look || refused) && (
              <button className="secondary" disabled={!usb.supported || !!usb.busy || busy} onClick={onLook}>
                Look again
              </button>
            )}
            <button className="ghost" onClick={onClose}>
              Cancel
            </button>
          </div>
        </>
      )}
      {phase === "running" && (
        <>
          <p role="status">Installing… {pct}%</p>
          <InstallProgress />
        </>
      )}
      <InstallOutcome install={install} done="Done. The bot is restarting." />
      {broke && (
        <>
          <Recovery focus onRetry={() => void install.run(target)} blocked={fwState === "missing" || blocking.length > 0 || !!usb.busy} />
          <InstallBlockers checks={blocking} stored />
        </>
      )}
      {(phase === "done" || broke) && (
        <div className="row">
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}
