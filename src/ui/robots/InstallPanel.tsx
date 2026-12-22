"use client";
import { useState } from "react";
import JSZip from "jszip";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { designTimeZone } from "@/behavior/settings";
import { findDevice, recordInstall, suffixOf } from "@/devices/logic";
import { useDevices } from "@/stores/devices";
import { canFlash, FlashError } from "@/flash/flasher";
import { withPortReleased } from "@/flash/linkSession";
import { installFirmware, wantsDevice } from "@/firmware/install";
import { timeZoneNote } from "@/firmware/settings";
import { loadFirmware, useFirmware } from "@/firmware/useFirmware";
import { addFirmware } from "@/export/buildPack";
import { emit } from "../ext/events";
import { BotLog } from "../guide/BotLog";

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function downloadBlob(data: BlobPart, name: string, type = "application/octet-stream") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The install step: one press writes the firmware and this design's settings to the bot over USB. */
export function InstallPanel() {
  const support = canFlash();
  const { state: fwState } = useFirmware();
  const [state, setState] = useState<"idle" | "flashing" | "done" | "error">("idle");
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState<FlashError | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** The bot the last install was on: its name and suffix, or "unknown" when the installer couldn't tell which it was. */
  const [saved, setSaved] = useState<{ name: string; suffix: string } | "unknown" | null>(null);
  const writeError = useDevices((s) => s.writeError);
  const zone = designTimeZone(useProject((s) => s.project), browserZone());

  const download = async (e: React.MouseEvent) => {
    e.preventDefault();
    const f = await loadFirmware();
    if (!f) {
      setNote("The firmware isn't available right now. Check your connection and try again.");
      return;
    }
    const zip = new JSZip();
    addFirmware(zip.folder("poiara-firmware")!, useProject.getState().project, f, zone);
    downloadBlob(await zip.generateAsync({ type: "blob" }), "poiara-firmware.zip", "application/zip");
  };

  const install = async () => {
    setErr(null);
    setNote(null);
    setSaved(null);
    setPct(0);
    setState("flashing");
    try {
      // The design as it is at the press: what is recorded and announced below, whatever is edited or opened meanwhile.
      const { project, designs, openId } = useProject.getState();
      const design = designs.find((d) => d.id === openId) ?? designs[0];
      const pressed = { designId: design.id, revision: revisionOf(project), snapshot: designSnapshot(project) };
      const timeZone = designTimeZone(project, browserZone());
      // The installer needs the port to itself: the page's device link lets go of it for the write.
      const res = await withPortReleased(() =>
        installFirmware(project, setPct, {
          name: displayName(design),
          timeZone,
          overridesFor: (mac) => (mac && findDevice(useDevices.getState().data.devices, mac)?.overrides) || {},
        }),
      );
      const at = new Date().toISOString();
      // Built now: this design keeps its parts from here on. By id: another design may be open by the time it ends.
      useProject.getState().markInstalled(design.id, at);
      const { mac, firmwareVersion } = res;
      if (mac) {
        useDevices.getState().setData((s) => ({ ...s, devices: recordInstall(s.devices, { ...pressed, mac, designName: displayName(design), settings: res.settings, firmwareVersion, at, timeZone, ownAddress: res.ownAddress }) }));
        setSaved({ name: res.settings.name, suffix: suffixOf(mac) });
      } else setSaved("unknown");
      emit("install:succeeded", { ...pressed, at, firmwareVersion, mac, timeZone });
      setState("done");
      if (res.device === "none" && wantsDevice(project)) setNote("Voice needs one more step: install again while you're online.");
    } catch (e) {
      setErr(e instanceof FlashError ? e : new FlashError(String(e), "Unplug the bot, plug it back in, and try again."));
      setState("error");
    }
  };

  return (
    <div className="action-panel">
      {support.ok ? (
        <>
          <p className="small">This replaces settings changed on the bot.</p>
          {timeZoneNote(zone) && <p className="issue" role="note">{timeZoneNote(zone)}</p>}
          <button className="primary big" onClick={install} disabled={state === "flashing" || fwState === "missing"}>
            {state === "flashing" ? `Installing… ${pct}%` : state === "done" ? "Installed ✓ — install again" : "Install to my bot"}
          </button>
          {fwState === "missing" && <p className="issue">The firmware isn&apos;t available right now. Check your connection and reload.</p>}
          {state === "flashing" && (
            <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${pct}%` }} />
            </div>
          )}
          {state === "done" && <p className="ok">Done. The bot is restarting — go to the next step.</p>}
          {state === "done" && saved && (
            <p className="small">
              {saved === "unknown" ? "The bot is installed, but its ID couldn't be read, so it isn't in My robots yet. Add it there over USB." : writeError ? `${saved.name} (${saved.suffix}) is installed. ${writeError}` : `Saved in My robots as ${saved.name} (${saved.suffix}).`}
            </p>
          )}
          {err && (
            <p className="issue" role="alert">
              {err.hint} <small>({err.message})</small>
            </p>
          )}
          {/* Unmounted while installing, so the log lets go of the USB port the installer needs. */}
          {state !== "flashing" && <BotLog autoOpen={state === "done"} />}
        </>
      ) : (
        <p className="issue" role="alert">
          {support.reason}
        </p>
      )}
      {note && <p className="issue">{note}</p>}
      <p className="small">
        <a href="#" onClick={download}>
          Download firmware
        </a>{" "}
        — the three firmware files, your settings and FLASH.txt with the esptool command, if you&apos;d rather install by hand.
      </p>
    </div>
  );
}
