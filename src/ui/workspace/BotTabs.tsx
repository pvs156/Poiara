"use client";
import { createElement, useState, type CSSProperties } from "react";
import { toneOf } from "@/landing/tones";
import { Viewer, type CameraView } from "../Viewer";
import { useDerived } from "../derive";
import { useGrowthNote, useModel, useUi, type Tab } from "../state";
import { tabPanel } from "../ext";
import { ExtBoundary } from "../ext/Slot";
import { useChecks } from "../ext/useChecks";
import { DeviceNote } from "../shell/ProjectDevices";
import { TabStrip, useShownTab } from "../shell/TabNav";
import { GrowToFit } from "../steps/GrowToFit";
import { PartsStep } from "../steps/Parts";
import { WireStep } from "../steps/Wire";
import { CodeStep } from "../steps/Code";
import { ExportStep } from "../steps/Export";
import { AdjustDrawer } from "./AdjustDrawer";
import { exportBlockers } from "./blockers";

const VIEWS: CameraView[] = ["front", "back", "left", "right", "top", "bottom", "iso"];

/** The Bot tab: the live 3D bot, its camera tools, and the Adjust drawer. */
function BotPanel({ onGo, adjust, setAdjust }: { onGo: (t: Tab) => void; adjust: boolean; setAdjust: (open: boolean) => void }) {
  const d = useDerived();
  const model = useModel();
  const [view, setView] = useState<CameraView>("iso");
  const [exploded, setExploded] = useState(0);
  const [nod, setNod] = useState(false);
  const [inside, setInside] = useState(false);
  const p = d.project.shell.params;
  const hasParts = d.project.parts.length > 0;
  const fitIssues = [...(d.pinError ? [d.pinError] : []), ...d.issues.map((i) => i.message)];
  const growth = useGrowthNote((s) => s.note);

  const on = (id: "face" | "clock") => d.project.features.some((f) => f.id === id && f.enabled);
  const tone = toneOf(p.color);

  return (
    <div className={adjust ? "bot-panel with-adjust" : "bot-panel"} style={{ "--room": tone.wall, "--room-ink": tone.ink } as CSSProperties}>
      <div className="stage" aria-label="3D view" role="region">
        {hasParts ? (
          <Viewer
            overlay={240}
            pieces={model.pieces}
            placements={d.placements}
            color={p.color}
            pivotZ={d.style.pivotZ(p)}
            size={{ width: p.width, depth: p.depth, height: p.height, top: d.style.topZ(p) }}
            screen={{ face: on("face"), clock: on("clock") }}
            ghost={inside}
            showParts={inside ? "all" : "none"}
            exploded={exploded}
            nodAnimate={nod}
            camera={view}
          />
        ) : (
          <div className="stage-empty">
            <p>This bot has no parts yet. Ask for a feature in the chat, or tick one in Adjust.</p>
          </div>
        )}
        <div className="stage-top">
          <button className={adjust ? "pill on" : "pill"} aria-expanded={adjust} aria-controls="adjust-drawer" onClick={() => setAdjust(!adjust)}>
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
              <path d="M4 6h8M15 6h1M4 14h2M9 14h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="13.5" cy="6" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="7.5" cy="14" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            Adjust
          </button>
          {hasParts && (
            <div className="model-status" data-testid="model-status">
              {d.issues.length
                ? "Fix the shape to rebuild"
                : model.status === "building" || model.status === "idle"
                  ? "Building model…"
                  : model.status === "error"
                    ? `Model error: ${model.error}`
                    : "Model ready"}
            </div>
          )}
        </div>
        {!adjust && fitIssues.length > 0 && (
          <div className="fit-warn" role="alert">
            <strong>It doesn&apos;t fit yet.</strong> {fitIssues[0]}
            {fitIssues.length > 1 && ` (and ${fitIssues.length - 1} more)`}{" "}
            <button className="linkish" onClick={() => setAdjust(true)}>
              Adjust it
            </button>
            {d.issues.length > 0 && <GrowToFit />}
          </div>
        )}
        {!adjust && !fitIssues.length && growth && (
          <div className="fit-note" role="status">
            {growth}
          </div>
        )}
        {hasParts && (
          <div className="stage-tools">
            <div className="views" role="group" aria-label="Camera views">
              {VIEWS.map((v) => (
                <button key={v} className={view === v ? "chip on" : "chip"} aria-pressed={view === v} onClick={() => setView(v)}>
                  {v === "iso" ? "3D" : v[0].toUpperCase() + v.slice(1)}
                </button>
              ))}
            </div>
            <label className="exploded">
              Exploded
              <input type="range" min={0} max={1} step={0.01} value={exploded} onChange={(e) => setExploded(+e.target.value)} />
            </label>
            <button className={inside ? "chip on" : "chip"} aria-pressed={inside} onClick={() => setInside(!inside)}>
              See inside
            </button>
            {d.project.parts.some((x) => x.partId === "servo-sg90") && (
              <button className={nod ? "chip on" : "chip"} aria-pressed={nod} onClick={() => setNod(!nod)}>
                {nod ? "Stop nod" : "Preview nod"}
              </button>
            )}
            <button className="pill go-export" aria-label="Go to Export" onClick={() => onGo("export")}>
              Export
              <span aria-hidden>→</span>
            </button>
          </div>
        )}
      </div>
      <AdjustDrawer open={adjust} onClose={() => setAdjust(false)} />
    </div>
  );
}

/** A stream-owned tab's panel (src/ui/ext), or nothing for a core tab. A panel that fails says so and leaves the tabs working. */
function ExtTabPanel({ tab, onGo }: { tab: Tab; onGo: (t: Tab) => void }) {
  const panel = tabPanel(tab);
  if (!panel) return null;
  return (
    <ExtBoundary label={`the ${tab} tab`} fallback={<p className="issue">This tab couldn&apos;t be shown. Reload the page to try again.</p>}>
      {createElement(panel, { onGo })}
    </ExtBoundary>
  );
}

/**
 * The bot side of the workspace: the tabs, and the panel of the open one (each one of the old steps). On a phone the
 * tabs are in the bar under the top bar instead (PhoneBar). A stream-owned tab shows only once its owner has
 * registered a panel; a saved tab that is not showing falls back to Bot.
 */
export function BotTabs({ onStartGuide, narrow = false }: { onStartGuide: () => void; narrow?: boolean }) {
  const setTab = useUi((s) => s.setTab);
  const tab = useShownTab();
  const blockers = exportBlockers(useDerived(), useChecks());
  // kept here so the drawer stays open across tab switches
  const [adjust, setAdjust] = useState(false);

  return (
    <div className="bot-tabs">
      {!narrow && <TabStrip onStartGuide={onStartGuide} />}
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className={tab === "bot" ? "tabpanel bot" : "tabpanel page"} tabIndex={tab === "bot" ? -1 : 0} key={tab}>
        {(tab === "behavior" || tab === "export") && <DeviceNote />}
        {tab === "bot" && <BotPanel onGo={setTab} adjust={adjust} setAdjust={setAdjust} />}
        {tab === "parts" && <PartsStep />}
        {tab === "wiring" && <WireStep />}
        {tab === "code" && <CodeStep />}
        {tab === "export" && <ExportStep blockers={blockers} onGo={setTab} onStartGuide={onStartGuide} />}
        <ExtTabPanel tab={tab} onGo={setTab} />
      </div>
    </div>
  );
}
