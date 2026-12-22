"use client";
import { useMemo } from "react";
import { designTimeZone } from "@/behavior/settings";
import { settingsFor, settingsSummary, timeZoneNote } from "@/firmware/settings";
import { useFirmware } from "@/firmware/useFirmware";
import { useDerived } from "../derive";

export const FIRMWARE_SOURCE_URL = "https://github.com/pvs156/Poiara/tree/main/firmware/poiara";

const LABEL = { loading: "Checking the firmware…", ready: "Firmware available", missing: "Firmware not available right now" } as const;

export function CodeStep() {
  const { project } = useDerived();
  const { state } = useFirmware();
  const timeZone = designTimeZone(project, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const settings = useMemo(() => settingsFor(project, { timeZone }), [project, timeZone]);
  const tzNote = timeZoneNote(timeZone);
  return (
    <section>
      <h1>Code</h1>
      <p className="lede">Every Poiara bot runs the same firmware. Your design only changes its settings.</p>
      <div className="compile-row">
        <span className={`badge status-${state === "ready" ? "ok" : state === "missing" ? "not-compiled" : "none"}`} data-testid="firmware-status">
          {LABEL[state]}
        </span>
      </div>
      <h2>Your bot&apos;s settings</h2>
      <p data-testid="settings-summary">{settingsSummary(settings)}</p>
      <p className="small" data-testid="install-zone">
        Time zone to install: {timeZone}, {project.behavior?.timeZone ? "set on the Behavior tab" : "from this browser"}.
      </p>
      {tzNote && (
        <p className="issue" role="note">
          {tzNote}
        </p>
      )}
      <pre className="code">{JSON.stringify(settings, null, 2)}</pre>
      <p className="small">
        <a href={FIRMWARE_SOURCE_URL} target="_blank" rel="noreferrer">
          See the firmware source
        </a>{" "}
        — every bot runs this code; the settings above tell it which parts you have and where they&apos;re wired.
      </p>
    </section>
  );
}
