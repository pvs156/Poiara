"use client";
import type { InstallTarget } from "@/devices/recovery";
import type { ProjectInstall } from "@/devices/installs";
import type { DeviceRecord } from "@/devices/types";
import { when } from "./files";

/** What an update can put on a device: the project as it is now, the version it has, or the one it had before. */
export type Choice = "current" | "again" | "earlier";
export type Targets = Record<Choice, InstallTarget | null>;

type Props = { record: DeviceRecord; install: ProjectInstall | null; targets: Targets; choice: Choice; onChoose: (c: Choice) => void };

/** Only when there is something to choose: a device with no changes and no earlier version just gets a reinstall. */
export function UpdateChoice({ record, install, targets, choice, onChoose }: Props) {
  const changes = install?.changes ?? [];
  const options: { id: Choice; label: string; note: string }[] = [];
  if (targets.current && changes.length) options.push({ id: "current", label: "Your project as it is now", note: install!.summary });
  if (targets.again) options.push({ id: "again", label: "The version it has now", note: `Installed ${when(record.installed!.at)}` });
  if (targets.earlier) options.push({ id: "earlier", label: "The version before", note: `Installed ${when(record.previous!.at)}` });
  if (options.length < 2) return null;
  return (
    <fieldset className="device-choice">
      <legend className="fw-title">What to install</legend>
      {options.map((o) => (
        <label key={o.id}>
          <input type="radio" name={`install-${record.mac}`} checked={choice === o.id} onChange={() => onChoose(o.id)} />
          <span>
            {o.label}
            <small>{o.note}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** What the chosen install means for the project and the hardware. */
export function ChoiceNote({ choice, name }: { choice: Choice; name: string }) {
  if (choice === "current") return <p className="note">This installs {name} as it is now. Parts, wiring and body stay the same.</p>;
  if (choice === "earlier")
    return <p className="note">This puts back the version this device had before. Parts, wiring and body stay the same, and it still gets the firmware shown above. Your project keeps its newer changes: to go back there too, use Restore in History.</p>;
  return <p className="note">This installs {name} as it was last installed on this robot. To put newer changes on it, use the design&apos;s build guide.</p>;
}
