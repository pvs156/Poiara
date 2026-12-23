"use client";
/** "Poiara was updated. Reload": for a tab that was opened before the site's latest release. It never reloads by itself. */
import { useEffect, useRef, useState } from "react";
import { exportProjectJson, useProject } from "@/model/store";
import { downloadBlob } from "@/ui/robots/files";
import { useInstalling } from "@/ui/robots/installing";
import { useWork } from "@/ui/workspace/work";
import { checkRelease, useRelease } from "./check";
import { isStored, keepDrafts, restoreDrafts, typedElsewhere } from "./typed";
import "./release.css";

/** Coming back to the tab asks the site at most this often. */
const EVERY_MS = 10 * 60_000;
const isLoadError = (e: unknown) => /ChunkLoadError|Failed to load chunk|dynamically imported module/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`);

export function NewRelease({ reload = () => window.location.reload() }: { reload?: () => void }) {
  const { newer, hidden } = useRelease();
  // A message on its way, or a robot being written, would be cut short.
  const busy = useWork((s) => [s.work, ...Object.values(s.earlier)].some((w) => w?.phase === "asking"));
  const installing = useInstalling((s) => s.on);
  const [why, setWhy] = useState<{ text: string; file?: boolean } | null>(null);
  const typedIn = useRef(new Set<Element>());

  useEffect(() => {
    restoreDrafts();
    let asked = -Infinity;
    const back = () => {
      if (document.visibilityState !== "visible" || performance.now() - asked < EVERY_MS) return;
      asked = performance.now();
      void checkRelease();
    };
    const failed = (e: Event) => {
      const { reason, error } = e as Event & { reason?: unknown; error?: unknown };
      if (isLoadError(reason ?? error)) void checkRelease();
    };
    const typed = (e: Event) => e.target instanceof Element && typedIn.current.add(e.target);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("unhandledrejection", failed);
    window.addEventListener("error", failed);
    document.addEventListener("input", typed, true);
    window.addEventListener("pagehide", keepDrafts);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("unhandledrejection", failed);
      window.removeEventListener("error", failed);
      document.removeEventListener("input", typed, true);
      window.removeEventListener("pagehide", keepDrafts);
    };
  }, []);

  const go = () => {
    if (!isStored()) return setWhy({ text: "This browser couldn't save your latest changes, so a reload would lose them.", file: true });
    const box = typedElsewhere(typedIn.current);
    if (box) return setWhy({ text: `What you typed in “${box}” may not be saved yet.` });
    reload();
  };
  const save = () => downloadBlob(exportProjectJson(useProject.getState().project), "my-bot.poiara.json", "application/json");

  const show = newer && !hidden && !busy && !installing;
  return (
    <div className={show ? "release" : "release off"}>
      {/* Always in the page, so that what appears in it is read out. */}
      <span role="status">{show ? (why?.text ?? "Poiara was updated.") : ""}</span>
      {show && why?.file && (
        <button className="secondary" onClick={save}>
          Save the project file
        </button>
      )}
      {show && (
        <button className={why ? "secondary" : "primary"} onClick={why ? reload : go}>
          {why ? "Reload anyway" : "Reload"}
        </button>
      )}
      {show && (
        <button
          className="ghost"
          aria-label="Not now"
          onClick={() => {
            setWhy(null);
            useRelease.setState({ hidden: true });
          }}
        >
          ✕
        </button>
      )}
    </div>
  );
}
