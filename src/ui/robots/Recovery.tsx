"use client";
import { useEffect, useRef } from "react";
import { suffixOf } from "@/devices/logic";
import type { DevicesState, PendingInstall } from "@/devices/types";
import { useDevices } from "@/stores/devices";
import { useInstalling } from "./installing";

/** Who an unfinished install was on, as far as it is known. */
function whoOf(p: PendingInstall, devices: DevicesState["devices"]): string {
  const name = devices.find((d) => d.mac === p.mac)?.nickname ?? p.designName;
  if (!p.mac) return name ?? "your robot";
  return name ? `${name} (${suffixOf(p.mac)})` : `robot ${suffixOf(p.mac)}`;
}

/**
 * "The last install did not finish": shown until an install on that robot succeeds. `onRetry` is null when this page
 * can't tell what was being installed. `blocked`: a check stops this design from being installed. `focus`: it just
 * happened, so the steps come into view and take the focus when they appear.
 */
export function Recovery({ onRetry, blocked = false, focus = false }: { onRetry: ((p: PendingInstall) => void) | null; blocked?: boolean; focus?: boolean }) {
  const { pending, devices } = useDevices((s) => s.data);
  const busy = useInstalling((s) => s.on);
  // An install that is still running has not failed to finish.
  const shown = !!pending && !busy;
  const box = useRef<HTMLElement>(null);
  const wanted = useRef(focus);
  useEffect(() => void (wanted.current = focus));
  useEffect(() => {
    if (shown && wanted.current) box.current?.focus();
  }, [shown]);
  if (!pending || busy) return null;
  const at = new Date(pending.startedAt);
  const when = Number.isNaN(at.getTime()) ? "" : ` on ${at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
  return (
    <section ref={box} tabIndex={-1} className="fw-recovery" aria-label="The last install did not finish">
      <p>
        <strong>The last install did not finish.</strong>
      </p>
      <p>
        It started{when} for {whoOf(pending, devices)}. The robot may not start until it is installed again. Its Wi-Fi and reminders were not touched.
        {pending.backup && pending.keep !== false && " A name, time zone, blink or nod you changed on it is saved in this browser and goes back on it."}
      </p>
      <ol>
        <li>Use a USB cable that carries data. Some only charge.</li>
        <li>Close other apps and tabs that use the robot&apos;s USB port.</li>
        <li>On the board, hold BOOT, tap RESET, then release BOOT.</li>
        <li>{onRetry ? "Press Retry." : "Open its design, go to Install the software in the build guide, and install again."}</li>
      </ol>
      <p className="note">What it needs for the retry is saved in this browser only. In another browser or on another computer, open the project and install it from its build guide: that repairs the robot too.</p>
      <div className="row">
        {onRetry && (
          <button className="primary" disabled={blocked} onClick={() => onRetry(pending)}>
            Retry
          </button>
        )}
        <button
          className="ghost"
          onClick={() => {
            if (confirm("Dismiss this? Do it only if the robot already works again. The settings saved for the retry are dropped.")) useDevices.getState().setData((s) => ({ ...s, pending: null }));
          }}
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}

/** This list is in one browser: how to get a device back in another one. */
export function Elsewhere() {
  return (
    <details className="fw-about">
      <summary>Using another browser or computer?</summary>
      <ol className="device-steps">
        <li>Get the project there: sign in to your account on both, or save a project file on the Export tab here and open it there.</li>
        <li>Open Devices there, plug in the robot and press Add a robot over USB. Its name, features and rules are read from the robot itself.</li>
        <li>Link it to its project. The other browser can&apos;t know which revision is on it, so install the project once from there: after that it shows the changes that are waiting.</li>
      </ol>
      <p>Wi-Fi details and the reminders you added on the robot stay on the robot.</p>
    </details>
  );
}
