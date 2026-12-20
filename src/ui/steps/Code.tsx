"use client";
import { useMemo } from "react";
import { settingsFor, settingsSummary } from "@/firmware/settings";
import { useFirmware } from "@/firmware/useFirmware";
import { useDerived } from "../derive";

export const FIRMWARE_SOURCE_URL = "https://github.com/pvs156/Poiara/tree/main/firmware/poiara";

const LABEL = { loading: "Checking the firmware…", ready: "Ready to install", missing: "Firmware not available right now" } as const;

export function CodeStep() {
  const { project } = useDerived();
  const { state } = useFirmware();
  const settings = useMemo(() => settingsFor(project, { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }), [project]);
  return (
    <section>
      <h1>Code</h1>
      <p className="lede">Every Poiara bot runs the same tested firmware. Your design only changes its settings.</p>
      <div className="compile-row">
        <span className={`badge status-${state === "ready" ? "ok" : state === "missing" ? "not-compiled" : "none"}`} data-testid="firmware-status">
          {LABEL[state]}
        </span>
      </div>
      <h2>Your bot&apos;s settings</h2>
      <p data-testid="settings-summary">{settingsSummary(settings)}</p>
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
