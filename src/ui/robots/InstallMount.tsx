"use client";
import { useEffect } from "react";
import { canFlash, loadInstaller } from "@/flash/flasher";
import { Sheet } from "../ext/TopbarDialogButton";
import { clearRun, isNews, setRobotsOpen, useInstalling } from "./installing";
import { useView } from "../make/view";
import { useUi } from "../state";
import { MyRobots } from "./MyRobots";
import { usePassingLink } from "./useInstall";

/** The install, when no open panel shows it: a robot that is being written must not be unplugged. */
function InstallStatus() {
  const { run, pct, watched, dialog } = useInstalling();
  const mode = useUi((s) => s.mode);
  if (!isNews(run) || dialog || watched === run.key) return null;
  const running = run.phase === "running";
  return (
    <div className="fw-status" data-mode={mode} role="group" aria-label="Install">
      {running ? (
        <p>
          <strong>
            Installing {run.name}: {pct}%
          </strong>{" "}
          Keep the bot plugged in and this page open.
        </p>
      ) : (
        <p role="status">
          <strong>{run.phase === "done" ? `${run.name} is installed.` : `Installing ${run.name} did not finish.`}</strong>
        </p>
      )}
      <div className="row">
        <button className="msg-btn" onClick={() => setRobotsOpen(true)}>
          Details
        </button>
        {!running && (
          <button className="ghost" onClick={() => clearRun(run.key)}>
            Hide
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Mounted once in Studio, in the design and in the guide: the Devices dialog, the install that no panel shows, and
 * the browser's question before the page is left while the bot is being written.
 */
export function InstallMount() {
  const writing = useInstalling((s) => s.writing);
  const dialog = useInstalling((s) => s.dialog);
  const guide = useUi((s) => s.mode === "guide");
  const building = useView((s) => s.building !== null) || guide;
  usePassingLink();
  useEffect(() => {
    if (building && canFlash().ok) void loadInstaller().catch(() => {}); // the install itself says it when it matters
  }, [building]);
  useEffect(() => {
    if (!writing) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [writing]);
  return (
    <>
      <InstallStatus />
      {dialog && <Sheet title="Devices" Dialog={MyRobots} onClose={() => setRobotsOpen(false)} />}
    </>
  );
}
