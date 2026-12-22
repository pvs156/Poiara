"use client";
/** The settings that apply to every rule: quiet hours and the time zone, and the time field they share with a rule. */
import { useState } from "react";
import { QUIET_COPY } from "@/behavior/describe";
import { TIME_ZONES } from "@/firmware/settings";
import type { Behavior } from "@/model/v1/behavior";

/** A time that is never empty: clearing the field keeps the last one, because a rule without a time could not be saved. */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (hhmm: string) => void }) {
  return <input className="beh-time" type="time" required aria-label={label} value={value} onChange={(e) => /^\d\d:\d\d/.test(e.target.value) && onChange(e.target.value.slice(0, 5))} />;
}

const NIGHT = { from: "22:00", to: "07:00" };

export function QuietHours({ design, value, onChange }: { design: string | null; value: Behavior["quietHours"]; onChange: (q: Behavior["quietHours"]) => void }) {
  /** The times from before they were switched off, for when they are switched on again in the same design. */
  const [last, setLast] = useState({ design, times: NIGHT });
  return (
    <>
      <h2>Quiet hours</h2>
      <div className="beh-fields">
        <label className="beh-switch">
          <input
            type="checkbox"
            aria-label="Use quiet hours"
            checked={!!value}
            onChange={(e) => {
              if (value) setLast({ design, times: value });
              onChange(!e.target.checked ? undefined : last.design === design ? last.times : NIGHT);
            }}
          />
          Use quiet hours
        </label>
        {value && (
          <>
            <span className="beh-pair">
              from <TimeField label="Quiet from" value={value.from} onChange={(from) => onChange({ ...value, from })} />
            </span>
            <span className="beh-pair">
              to <TimeField label="Quiet to" value={value.to} onChange={(to) => onChange({ ...value, to })} />
            </span>
          </>
        )}
      </div>
      {value && <p className="small">{QUIET_COPY}</p>}
    </>
  );
}

export function ZonePicker({ value, onChange }: { value: string | undefined; onChange: (zone: string | undefined) => void }) {
  const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <>
      <h2>Time zone</h2>
      <select className="beh-select" aria-label="Time zone" value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">This browser&apos;s: {browser}</option>
        {value && !TIME_ZONES.includes(value) && <option value={value}>{value}</option>}
        {TIME_ZONES.map((z) => (
          <option key={z} value={z}>
            {z.replaceAll("_", " ")}
          </option>
        ))}
      </select>
      <p className="small">Pick the zone the bot will live in if it isn&apos;t this one.</p>
    </>
  );
}
