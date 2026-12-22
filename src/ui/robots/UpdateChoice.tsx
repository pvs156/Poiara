"use client";
import type { InstallTarget } from "@/devices/recovery";
import type { InstallState, ProjectInstall } from "@/devices/installs";
import type { DeviceRecord } from "@/devices/types";
import { when } from "./files";

/** What an update can put on a device: the project as it is now, the version it has, or the one it had before. */
export type Choice = "current" | "again" | "earlier";
export type Targets = Record<Choice, InstallTarget | null>;

type Props = { record: DeviceRecord; /** What is known about the version on it. */ state: InstallState; install: ProjectInstall | null; targets: Targets; choice: Choice; onChoose: (c: Choice) => void };

/** Only when there is something to choose: a device with no changes and no earlier version just gets a reinstall. */
export function UpdateChoice({ record, state, install, targets, choice, onChoose }: Props) {
  const known = state === "installed";
  const pending = !known || !!install?.changes.length;
  const options: { id: Choice; label: string; note: string }[] = [];
  if (targets.current && pending) options.push({ id: "current", label: "Your project as it is now", note: known ? install!.summary : "Replaces what is on it" });
  if (targets.again) options.push({ id: "again", label: known ? "The version it has now" : "The version this browser last installed", note: `Installed ${when(record.installed!.at)}` });
  if (targets.earlier) options.push({ id: "earlier", label: known ? "The version before" : "The one before that", note: `Installed ${when(record.previous!.at)}` });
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
export function ChoiceNote({ choice, name, state }: { choice: Choice; name: string; state: InstallState }) {
  if (state !== "installed") return <p className="note">This replaces what is on the robot with {name}. It only works if the robot is wired for that.</p>;
  if (choice === "current") return <p className="note">This installs {name} as it is now. Parts, wiring and body stay the same.</p>;
  if (choice === "earlier")
    return <p className="note">This puts back the version this device had before. Parts, wiring and body stay the same, and it still gets the firmware shown above. Your project keeps its newer changes: to go back there too, use Restore in History.</p>;
  return <p className="note">This installs {name} as it was last installed on this robot. To put newer changes on it, use the design&apos;s build guide.</p>;
}
