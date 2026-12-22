"use client";
import { useId, useRef, useState } from "react";
import { BACKUP_MAX_BYTES, backupName, backupText, readBackup, type BackupOf } from "@/devices/backup";
import { BLINK, EDITABLE_FIELDS, NOD_EVERY_MAX, editableDiff, editableOf, fitChanges, fitName, sameValue, type Editable } from "@/devices/fields";
import { expectedSettings } from "@/devices/logic";
import { zoneFor, zoneNames } from "@/devices/timezone";
import type { DeviceRecord } from "@/devices/types";
import { SERVO_SAFE, posixTz, timeZoneNote } from "@/firmware/settings";
import { downloadBlob, when } from "./files";
import { useInstalling } from "./installing";
import type { RobotUsb } from "./useRobotUsb";

/** The form as typed: numbers stay text until they are sent. `zone` is "" for a rule that no named zone has. */
type Form = { name: string; zone: string; tz: string; blink: string; min: string; max: string; every: string };
const formOf = (e: Editable, zone?: string): Form => ({ name: e.name, zone: zoneFor(e.tz, zone) ?? "", tz: e.tz, blink: String(e.blink), min: String(e.nod.min), max: String(e.nod.max), every: String(e.nod.every) });
const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN);
const within = (n: number, min: number, max: number) => n >= min && n <= max;

/** Why the form can't be sent, one line each. */
function problems(f: Form): string[] {
  const out: string[] = [];
  if (!fitName(f.name)) out.push("Give the robot a name.");
  if (!within(num(f.blink), BLINK.min, BLINK.max)) out.push(`Blink is ${BLINK.min} to ${BLINK.max} seconds.`);
  if (![f.min, f.max].every((v) => within(num(v), SERVO_SAFE.min, SERVO_SAFE.max))) out.push(`Nod angles go from ${SERVO_SAFE.min} to ${SERVO_SAFE.max} degrees.`);
  if (!within(num(f.every), 0, NOD_EVERY_MAX)) out.push(`Nodding on its own is 0 to ${NOD_EVERY_MAX} seconds.`);
  return out;
}

/** What this robot holds as far as the page knows: its last reading, else what was installed. */
export function knownSettings(r: DeviceRecord): Editable | null {
  return r.lastRead ? editableOf(r.lastRead.settings) : expectedSettings(r);
}

/**
 * Name, time zone, blink and nod of one robot. Typing changes nothing: only "Apply over USB" sends, and only the
 * fields that were changed (all four after loading a backup). Also the settings backup, which restores through here.
 */
export function ApplyOverUsb({ record, usb }: { record: DeviceRecord; usb: RobotUsb }) {
  const base = knownSettings(record);
  const [edits, setEdits] = useState<Partial<Form>>({});
  /** What was loaded into the form, in words; null when it was only typed in. */
  const [restored, setRestored] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const installing = useInstalling((s) => s.on);
  const file = useRef<HTMLInputElement>(null);
  const id = useId();
  if (!base) return <p className="note">Press Check over USB first, so this page knows what the robot has now.</p>;

  const form = { ...formOf(base, record.zone), ...edits };
  const set = (patch: Partial<Form>) => setEdits((e) => ({ ...e, ...patch }));
  const wrong = problems(form);
  const next = wrong.length ? {} : fitChanges({ name: form.name, tz: form.tz, blink: num(form.blink), nod: { min: num(form.min), max: num(form.max), every: num(form.every) } });
  const changed = EDITABLE_FIELDS.filter((f) => next[f] !== undefined && (restored !== null || !sameValue(f, next[f]!, base[f])));
  const nods = (record.lastRead ?? record.installed)?.settings.features.includes("nod");
  const zoneNote = form.zone ? timeZoneNote(form.zone) : null;

  const reset = () => {
    setEdits({});
    setRestored(null);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const send = Object.fromEntries(changed.map((f) => [f, next[f]])) as Partial<Editable>;
    if (await usb.apply(record, send, form.zone || undefined)) reset();
  };
  const load = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFileError(null);
    const read = picked.size > BACKUP_MAX_BYTES ? readBackup("") : readBackup(await picked.text().catch(() => ""));
    if (file.current) file.current.value = ""; // the same file can be chosen again
    if (!read.ok) return setFileError(read.message);
    setEdits(formOf(read.values, record.zone));
    setRestored(`from the backup of ${read.from ? `${read.from.name} (${read.from.suffix})` : "this file"}`);
  };
  const download = (of: BackupOf) => {
    const text = backupText(record, new Date().toISOString(), of);
    if (text) downloadBlob(text, backupName(record, of), "application/json");
  };
  const before = record.backup && { at: record.backup.at, values: { ...base, ...fitChanges(editableOf(record.backup.settings)) } };
  const differs = before ? editableDiff(base, before.values, { from: record.zone }) : [];
  const loadBefore = () => {
    if (!before) return;
    setFileError(null);
    setEdits(formOf(before.values));
    setRestored("the settings from before the last install");
  };

  return (
    <div className="robot-settings">
      <form onSubmit={submit} aria-label={`Settings of ${record.nickname}`}>
        <label>
          Name
          <input type="text" value={form.name} maxLength={24} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label>
          Time zone
          <select value={form.zone} onChange={(e) => set(e.target.value ? { zone: e.target.value, tz: posixTz(e.target.value) } : { zone: "", tz: base.tz })}>
            {!form.zone && <option value="">As it is now ({form.tz})</option>}
            {zoneNames().map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        {zoneNote && <p className="note">{zoneNote}</p>}
        <label>
          Blink every (seconds)
          <input type="number" inputMode="numeric" min={BLINK.min} max={BLINK.max} value={form.blink} onChange={(e) => set({ blink: e.target.value })} />
        </label>
        {nods ? (
          <div className="robot-nod">
            <label>
              Nod from (degrees)
              <input type="number" inputMode="numeric" min={SERVO_SAFE.min} max={SERVO_SAFE.max} value={form.min} onChange={(e) => set({ min: e.target.value })} />
            </label>
            <label>
              Nod to (degrees)
              <input type="number" inputMode="numeric" min={SERVO_SAFE.min} max={SERVO_SAFE.max} value={form.max} onChange={(e) => set({ max: e.target.value })} />
            </label>
            <label>
              On its own every (seconds)
              <input type="number" inputMode="numeric" min={0} max={NOD_EVERY_MAX} value={form.every} aria-describedby={`${id}-every`} onChange={(e) => set({ every: e.target.value })} />
            </label>
            <p className="note" id={`${id}-every`}>
              0 means it nods only when something happens.
            </p>
          </div>
        ) : (
          <p className="note">This robot has no nodding head, so there is no nod to set.</p>
        )}
        {restored !== null && <p className="note">Loaded {restored}. Nothing is sent until you press Apply over USB.</p>}
        {wrong.map((w) => (
          <p key={w} className="issue">
            {w}
          </p>
        ))}
        <div className="row">
          <button type="submit" className="primary" disabled={!changed.length || !usb.supported || !!usb.busy || installing}>
            Apply over USB
          </button>
          {(Object.keys(edits).length > 0 || restored !== null) && (
            <button type="button" className="ghost" onClick={reset}>
              Undo edits
            </button>
          )}
        </div>
        <p className="note">Its features, wiring and key stay as they are.</p>
      </form>
      <h4>Backup</h4>
      <p className="note">{record.lastRead ? "The settings last read from this robot, as a file. Its key and Wi-Fi details are never in it." : "Press Check over USB first: a backup holds what was read from the robot."}</p>
      <div className="row">
        <button type="button" className="msg-btn" disabled={!record.lastRead} onClick={() => download("read")}>
          Download settings backup
        </button>
        <button type="button" className="msg-btn" onClick={() => file.current?.click()}>
          Restore from a backup
        </button>
        <input ref={file} type="file" hidden accept="application/json,.json" aria-label={`Backup file for ${record.nickname}`} onChange={load} />
      </div>
      {before && (
        <section className="robot-before" aria-label="Settings from before the last install">
          <p>
            <strong>Settings from before the last install</strong> ({when(before.at)})
          </p>
          <p className="note">{differs.length ? `What it had then: ${differs.map((c) => `${c.label.toLowerCase()} ${c.to}`).join("; ")}.` : "The same name, time zone, blink and nod as now."}</p>
          <div className="row">
            <button type="button" className="msg-btn" onClick={loadBefore}>
              Load
            </button>
            <button type="button" className="msg-btn" onClick={() => download("before")}>
              Download
            </button>
          </div>
        </section>
      )}
      {fileError && (
        <p className="issue" role="alert">
          {fileError}
        </p>
      )}
    </div>
  );
}
