"use client";
import { useState } from "react";
import JSZip from "jszip";
import { useProject } from "@/model/store";
import { canFlash, FlashError } from "@/flash/flasher";
import { withPortReleased } from "@/flash/linkSession";
import { installFirmware, wantsDevice } from "@/firmware/install";
import { timeZoneNote } from "@/firmware/settings";
import { loadFirmware, useFirmware } from "@/firmware/useFirmware";
import { addFirmware } from "@/export/buildPack";
import { BotLog } from "../guide/BotLog";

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

  const download = async (e: React.MouseEvent) => {
    e.preventDefault();
    const f = await loadFirmware();
    if (!f) {
      setNote("The firmware isn't available right now. Check your connection and try again.");
      return;
    }
    const zip = new JSZip();
    addFirmware(zip.folder("poiara-firmware")!, useProject.getState().project, f, Intl.DateTimeFormat().resolvedOptions().timeZone);
    downloadBlob(await zip.generateAsync({ type: "blob" }), "poiara-firmware.zip", "application/zip");
  };

  const install = async () => {
    setErr(null);
    setNote(null);
    setPct(0);
    setState("flashing");
    try {
      const { project, designs, openId } = useProject.getState();
      const id = (designs.find((d) => d.id === openId) ?? designs[0]).id; // the design `project` comes from
      // The installer needs the port to itself: the page's device link lets go of it for the write.
      const res = await withPortReleased(() => installFirmware(project, setPct));
      // Built now: this design keeps its parts from here on. By id: another design may be open by the time it ends.
      useProject.getState().markInstalled(id, new Date().toISOString());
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
          {timeZoneNote(Intl.DateTimeFormat().resolvedOptions().timeZone) && <p className="issue" role="note">{timeZoneNote(Intl.DateTimeFormat().resolvedOptions().timeZone)}</p>}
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
