"use client";
import { useState } from "react";
import { FEATURES } from "@/catalog/features";
import { STYLES } from "@/geometry/styles";
import { contradicted, installsOf, listOf, STATE_TEXT, stateOf } from "@/devices/installs";
import { earlierOf } from "@/devices/recovery";
import { addressOf, changedOnRobot, firmwareOf, keepRobotValues, replaceValues, statusText, suffixOf, removeDevice, UNKNOWN_VERSION, upsertDevice } from "@/devices/logic";
import { keptOnRobot, PENDING_NOTE, type PendingKind } from "@/devices/pending";
import type { DeviceRecord } from "@/devices/types";
import { displayName, type LocalDesign } from "@/model/designs";
import { useDevices } from "@/stores/devices";
import { ApplyOverUsb } from "./ApplyOverUsb";
import { browserZone, when } from "./files";
import { clearRun, isNews, useInstalling, useUnfinished, type RunKey } from "./installing";
import { LinkProject } from "./LinkProject";
import type { Choice } from "./UpdateChoice";
import { UpdatePanel } from "./UpdatePanel";
import type { Look, RobotUsb } from "./useRobotUsb";

const KINDS: PendingKind[] = ["settings", "install", "rebuild"];

/** One line per changed field: "Width: 80 mm → 85 mm". */
function Changes({ list }: { list: { field: string; label: string; from: string; to: string }[] }) {
  return (
    <ul className="robot-changes">
      {list.map((c) => (
        <li key={c.field}>
          {c.label}: {c.from} → {c.to}
        </li>
      ))}
    </ul>
  );
}

/** A robot: who it is, what was last known about it, and its saved, installed and pending states kept apart. */
export function RobotCard({ record, design, usb }: { record: DeviceRecord; design: LocalDesign | null; usb: RobotUsb }) {
  const [editing, setEditing] = useState(false);
  const [updating, setUpdating] = useState<Choice | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  const installing = useInstalling((s) => s.on);
  const { mac, installed, nickname } = record;
  const key: RunKey = `card:${mac}`;
  /** An install started from this card is shown here, also after Devices was closed and opened again. */
  const news = useInstalling((s) => s.run?.key === key && isNews(s.run));
  const open = updating !== null || news;
  const suffix = suffixOf(mac);
  const address = addressOf(record);
  const firmware = firmwareOf(record);
  const live = usb.liveMac === mac;
  const busy = usb.busy?.on === mac ? usb.busy.text : null;
  const notice = usb.notice?.on === mac ? usb.notice : null;
  const unfinished = useUnfinished();
  const state = stateOf(record, unfinished);
  const broke = state === "unfinished";
  /** Nothing is compared with an install that is not what the robot has. */
  const known = state === "installed";
  const changed = broke ? [] : changedOnRobot(record);
  const here = { name: design ? displayName(design) : "", timeZone: browserZone() };
  const on = design ? (installsOf(design, [record], here.timeZone, unfinished)[0] ?? null) : null;
  const pending = on?.changes ?? [];
  const earlier = known ? earlierOf(record, here.timeZone) : null;
  const kept = design && known ? keptOnRobot(design.doc, record, here) : [];
  const save = (fn: (list: DeviceRecord[]) => DeviceRecord[]) => useDevices.getState().setData((s) => ({ ...s, devices: fn(s.devices) }));
  const off = !usb.supported || !!usb.busy || installing;
  /** Opens the update panel and asks the robot what it runs, in the press itself: the port picker needs one. */
  const inspect = async (what: Choice) => {
    clearRun(key);
    setUpdating(what);
    setLook(null);
    if (installed) setLook(await usb.inspect(record));
  };
  const close = () => {
    setUpdating(null);
    clearRun(key);
  };

  return (
    <article className="robot-card" aria-label={`${nickname} ${suffix}`}>
      <header className="robot-head">
        <h3>{nickname}</h3>
        <span className="robot-suffix" title="The last four characters of its ID. The robot shows the same four on its own page.">
          {suffix}
        </span>
        {(design || record.designName) && <span className="robot-design">{design ? displayName(design) : record.designName}</span>}
      </header>
      <p className={live ? "robot-status live" : "robot-status"} role="status">
        {statusText(record, usb.liveMac)}
      </p>
      <dl className="robot-facts">
        <dt>Firmware</dt>
        <dd>{broke ? "not known" : firmware ? `${firmware.version} (${firmware.source === "robot" ? "the robot said so" : "installed from here"})` : UNKNOWN_VERSION}</dd>
        <dt>Installed</dt>
        <dd>{broke ? "The last install did not finish" : installed ? `${when(installed.at)}${known ? "" : ". It was changed since"}` : "Not installed from this browser"}</dd>
        <dt>Last contact</dt>
        <dd>{record.lastContactAt ? `${when(record.lastContactAt)} over USB` : "none yet"}</dd>
        {address && (
          <>
            <dt>Address</dt>
            <dd>
              <a href={`http://${address}`} target="_blank" rel="noreferrer">
                {address}
              </a>
            </dd>
          </>
        )}
      </dl>

      <div className="row">
        <button className="secondary" disabled={off} onClick={() => void usb.check(record)}>
          Check over USB
        </button>
        <button className="ghost" disabled={off} onClick={() => void usb.check(record, true)}>
          Choose another robot
        </button>
      </div>
      {busy && (
        <p className="note" role="status">
          {busy}
        </p>
      )}
      {notice && (
        <div className={notice.ok ? "robot-notice" : "robot-notice issue"} role={notice.ok ? "status" : "alert"}>
          <p>{notice.text}</p>
          {notice.canAdd && (
            <button className="msg-btn" disabled={off} onClick={() => void usb.add(mac, false)}>
              Add it to Devices
            </button>
          )}
        </div>
      )}

      {changed.length > 0 && (
        <section className="robot-changed">
          <h4>Changed on the robot since install</h4>
          <Changes list={changed} />
          <div className="row">
            <button className="msg-btn" onClick={() => save((list) => upsertDevice(list, keepRobotValues(record)))}>
              Keep the robot&apos;s values
            </button>
            <button className="msg-btn" disabled={off} onClick={() => void usb.apply(record, replaceValues(record))}>
              Replace them
            </button>
          </div>
        </section>
      )}

      <div className="robot-states">
        <section>
          <h4>Saved</h4>
          {design ? (
            <p>
              Your design {displayName(design)}, last saved {when(design.updatedAt)}.
            </p>
          ) : (
            <p>{record.designId ? "The design is no longer in this browser. The robot still has the installed copy." : "No design here belongs to this robot. Install one from its build guide, or link it to its project below."}</p>
          )}
          {!installed && <LinkProject record={record} />}
        </section>
        <section>
          <h4>Installed</h4>
          {broke ? (
            <p>
              {STATE_TEXT.unfinished}. To finish it, press Retry under &quot;The last install did not finish&quot;.
            </p>
          ) : state === "other" ? (
            <p>
              {STATE_TEXT.other}. Its {listOf(contradicted(record))} are different.
            </p>
          ) : installed ? (
            <p>
              {STYLES[installed.snapshot.shell.styleId].name} body, {installed.snapshot.features.filter((f) => f.enabled).map((f) => FEATURES[f.id].name.toLowerCase()).join(", ") || "no features"}. Revision <code>{installed.revision}</code>.
            </p>
          ) : (
            <p>This robot was not installed from this browser, so the page can&apos;t say which design it has.</p>
          )}
        </section>
        <section>
          <h4>Pending</h4>
          {!design || !installed || broke ? (
            <p>Nothing to compare.</p>
          ) : !known ? (
            <p>Nothing to compare: this browser doesn&apos;t have the version that is on it. To put this project on it, press Update or reinstall.</p>
          ) : pending.length + kept.length === 0 ? (
            <p>Nothing pending. The saved design is the one that was installed.</p>
          ) : (
            <>
              {pending.length > 0 && (
                <p>
                  <strong>{on!.summary}.</strong>
                </p>
              )}
              {KINDS.filter((k) => pending.some((c) => c.kind === k)).map((k) => (
                <div key={k}>
                  <Changes list={pending.filter((c) => c.kind === k)} />
                  {!on?.hardwareSame && <p className="note">This {PENDING_NOTE[k]}.</p>}
                </div>
              ))}
              {pending.length > 0 && on?.hardwareSame && (
                <button className="msg-btn strong" disabled={off || open} onClick={() => void inspect("current")}>
                  Update this device
                </button>
              )}
              {kept.length > 0 && (
                <div>
                  <ul className="robot-changes">
                    {kept.map((c) => (
                      <li key={c.field}>
                        {c.label}: the design has {c.from}, the robot keeps {c.to}
                      </li>
                    ))}
                  </ul>
                  <p className="note">These were changed on the robot itself. To use the design&apos;s, install from the build guide with &quot;Keep the settings I changed on the bot&quot; unticked.</p>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <p className="note">
        Reminders are kept on the robot.{" "}
        {address ? (
          <>
            Add and delete them on its own page:{" "}
            <a href={`http://${address}`} target="_blank" rel="noreferrer">
              open it
            </a>{" "}
            from the same Wi-Fi.
          </>
        ) : (
          "Add and delete them on its own page, at the address on its screen."
        )}
      </p>

      <div className="robot-foot">
        <div className="row">
          <button className="msg-btn" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            Change settings
          </button>
          <button className="msg-btn" aria-expanded={open} disabled={installing || (off && !open)} onClick={() => (open ? close() : void inspect(state === "other" ? "current" : "again"))}>
            Update or reinstall
          </button>
          {earlier && (
            <button className="msg-btn" disabled={off || open} onClick={() => void inspect("earlier")}>
              Go back to the version before
            </button>
          )}
        </div>
        <button
          className="ghost"
          disabled={installing}
          onClick={() => {
            if (confirm(`Remove ${nickname} (${suffix}) from Devices? The robot itself is unchanged: it keeps running what is installed on it.`)) save((list) => removeDevice(list, mac));
          }}
        >
          Remove from Devices
        </button>
      </div>
      {open && <UpdatePanel key={updating ?? "again"} record={record} design={design} install={on} first={updating ?? "again"} usb={usb} look={look} onLook={() => void inspect(updating ?? "again")} onClose={close} />}
      {editing && <ApplyOverUsb record={record} usb={usb} />}
    </article>
  );
}
