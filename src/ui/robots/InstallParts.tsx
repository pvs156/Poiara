"use client";
/** What every install shows, wherever it is started: what will change, what stops it, how it went, and the firmware itself. */
import { boardText } from "@/firmware/compat";
import type { InstallResult } from "@/firmware/install";
import type { FirmwareManifest } from "@/firmware/manifest";
import { earlierReleases, NO_EARLIER } from "@/firmware/releases";
import { editableDiff, editableOf } from "@/devices/fields";
import { suffixOf } from "@/devices/logic";
import type { VersionReport } from "@/devices/usb";
import type { Check } from "@/feasibility/types";
import { useDevices } from "@/stores/devices";
import { openCheck } from "../Readiness";
import { useInstalling, type InstallState } from "./installing";

const FOUR = "Its name, time zone, blink and nod";

/** The two lists, following the keep box. `unsure`: the box is unticked, but a robot from Devices keeps what is its own. `unknown`: no robot here has this design, so there may be nothing to compare its settings with. */
export function WhatChanges({ keep, onKeep, disabled, unsure, unknown }: { keep: boolean; onKeep: (keep: boolean) => void; disabled?: boolean; unsure?: boolean; unknown?: boolean }) {
  const replaced = ["The firmware", "Features and pins, from your design", ...(keep ? [] : [unsure ? `${FOUR}, unless the robot is in Devices` : FOUR])];
  const kept = ["Wi-Fi", "Reminders", "The bot's key", ...(keep ? ["Its name, time zone, blink or nod, if you changed them on the bot"] : [])];
  return (
    <div className="fw-changes">
      {([["Replaced", replaced], ["Kept", kept]] as const).map(([title, items]) => (
        <div key={title}>
          <p className="fw-title" aria-hidden>
            {title}
          </p>
          <ul aria-label={title}>
            {items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      ))}
      <label className="fw-keep">
        <input type="checkbox" checked={keep} disabled={disabled} onChange={(e) => onKeep(e.target.checked)} />
        Keep the settings I changed on the bot
      </label>
      {unsure && <p className="note">A robot that is already in Devices keeps what you changed on it.</p>}
      {keep && unknown && <p className="note">On a robot this browser didn&apos;t install, all four stay.</p>}
    </div>
  );
}

/** The checks that stop this install, or nothing. `stored`: what would be installed is the copy kept with the robot, which editing the design does not change. */
export function InstallBlockers({ checks, stored }: { checks: Check[]; stored?: boolean }) {
  if (!checks.length) return null;
  return (
    <div className="issue" role="note" aria-label="Before you install">
      {stored ? "The copy stored with the robot can't be installed as it is. Fix the design, then install it from the build guide:" : "Fix this in the design before you install:"}
      <ul className="fw-list">
        {checks.map((c) => (
          <li key={c.id}>
            {c.label}: {c.detail}
          </li>
        ))}
      </ul>
      {!stored && (
        <button className="msg-btn" onClick={openCheck}>
          Fix on Check
        </button>
      )}
    </div>
  );
}

export function InstallProgress() {
  const { on, pct } = useInstalling();
  if (!on) return null;
  return (
    <>
      <div className="progress" role="progressbar" aria-label="Installing" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <p className="small">{pct >= 100 ? "Checking what was written. Keep the bot plugged in." : "Keep the bot plugged in and this page open."}</p>
    </>
  );
}

function reportText(r: VersionReport | "waiting", wanted: string): string {
  if (r === "waiting") return "Waiting for the bot to say which version it runs…";
  if (r.kind === "same") return `The bot reported version ${r.version}.`;
  if (r.kind === "different") return `The bot reported version ${r.version}, not ${wanted}.`;
  if (r.kind === "other") return `Another robot answered (${suffixOf(r.mac)}) — not confirmed.`;
  return "The bot did not answer yet — not confirmed.";
}

/** The bot had a name, time zone, blink or nod that this install replaced. */
const replacedOwn = ({ backup, settings }: InstallResult) => !!backup && editableDiff(editableOf(backup), editableOf(settings)).length > 0;

/** How the install went. Two separate facts: what was written, and what the restarted bot says. */
export function InstallOutcome({ install: { state, ask }, done }: { install: { state: InstallState; ask: () => Promise<void> }; done: string }) {
  const writeError = useDevices((s) => s.writeError);
  const { phase, board, result, error, report, needsKey } = state;
  return (
    <>
      {board && <p className="small">Board: {boardText(board)}.</p>}
      {phase === "done" && result && (
        <>
          <p className="ok">{done}</p>
          <ul className="fw-result" aria-label="Result">
            <li>{result.checked ? "Written and checked." : "Written. It couldn't be read back, so it wasn't checked."}</li>
            {report && (
              <li role="status" className={report !== "waiting" && report.kind === "different" ? "fw-differs" : undefined}>
                {reportText(report, result.firmwareVersion)}
              </li>
            )}
          </ul>
          {report && report !== "waiting" && report.kind !== "same" && (
            <div className="fw-ask">
              <p className="small">
                {report.kind === "different"
                  ? "It may still run the older firmware. Unplug it, plug it back in and ask again. If it says the same, install again."
                  : report.kind === "other"
                    ? "Plug in the bot you installed, then ask again."
                    : "It may still be restarting. If its screen shows the Wi-Fi setup, finish that first, then ask again."}
              </p>
              <button className="msg-btn" onClick={() => void ask()}>
                Ask the bot again
              </button>
            </div>
          )}
          <p className="small">
            {!result.mac
              ? "The bot is installed, but its ID couldn't be read, so it isn't in Devices yet. Add it there over USB."
              : writeError
                ? `${result.settings.name} (${suffixOf(result.mac)}) is installed. ${writeError}`
                : `Saved in Devices as ${result.settings.name} (${suffixOf(result.mac)}).`}
          </p>
          {result.mac && !writeError && replacedOwn(result) && <p className="small">The settings it had before are saved in Devices, under Change settings.</p>}
          {needsKey && (
            <p className="issue">
              {result.keyLimit
                ? "Speech and voice aren't on yet: Poiara has reached today's limit for new voice keys. Everything else is installed. Install again tomorrow to turn them on."
                : "Speech and voice need one more step: install again while you're online."}
            </p>
          )}
        </>
      )}
      {phase === "error" && error && (
        <p className="issue" role="alert">
          {error.hint} <small>({error.message})</small>
        </p>
      )}
    </>
  );
}

/** What is new in the firmware this page installs, and the versions before it. */
export function FirmwareNotes({ manifest }: { manifest: FirmwareManifest }) {
  const earlier = earlierReleases(manifest);
  return (
    <>
      {!!manifest.notes?.length && (
        <>
          <p className="fw-title">What&apos;s new</p>
          <ul className="fw-list">
            {manifest.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}
      <p className="fw-title">Earlier versions</p>
      {earlier.length ? (
        <ul className="fw-list">
          {earlier.map((r) => (
            <li key={r.version}>
              {r.version}
              {r.notes?.length ? `: ${r.notes.join(" ")}` : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p>{NO_EARLIER}</p>
      )}
    </>
  );
}
