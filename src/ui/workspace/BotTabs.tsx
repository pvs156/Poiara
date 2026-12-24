"use client";
import { createElement } from "react";
import { useDerived } from "../derive";
import { TAB_LABEL, useUi, type Tab } from "../state";
import { tabPanel } from "../ext";
import { ExtBoundary } from "../ext/Slot";
import { useChecks } from "../ext/useChecks";
import { Icon } from "../make/icons";
import { RobotStage } from "../make/RobotStage";
import { look, setView, useView } from "../make/view";
import { DeviceNote } from "../shell/ProjectDevices";
import { TabStrip, useShownTab } from "../shell/TabNav";
import { PartsStep } from "../steps/Parts";
import { WireStep } from "../steps/Wire";
import { CodeStep } from "../steps/Code";
import { ExportStep } from "../steps/Export";
import { AdjustDrawer } from "./AdjustDrawer";
import { exportBlockers } from "./blockers";
import { EmptyState } from "./EmptyState";
import { PromisePanel } from "./PromisePanel";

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

const Back = ({ onClick }: { onClick: () => void }) => (
  <button className="mk-back" aria-label="Back to the robot" onClick={onClick}>
    <Icon of="back" />
    <span aria-hidden>Robot</span>
  </button>
);

/** What it will do, or the hand controls, beside the robot. */
function Drawer() {
  const drawer = useView((s) => s.drawer);
  const close = () => setView({ drawer: null });
  if (drawer === "adjust") return <AdjustDrawer onClose={close} />;
  if (drawer !== "summary") return null;
  return (
    <aside className="adjust" id="summary-drawer" aria-label="Summary">
      <div className="adjust-head">
        <h2>Summary</h2>
        <button className="icon-btn" aria-label="Close Summary" onClick={close}>
          <Icon of="close" />
        </button>
      </div>
      <div className="adjust-body">
        <PromisePanel />
      </div>
    </aside>
  );
}

/**
 * The robot's side of the page. The robot itself is always there; its code, the details (each one of the old steps)
 * and the ready designs open over it. A saved tab that nobody fills falls back to the robot.
 */
export function BotTabs({ onStartGuide }: { onStartGuide: () => void }) {
  const setTab = useUi((s) => s.setTab);
  const shown = useShownTab();
  const hasParts = useDerived().project.parts.length > 0;
  const tab = hasParts || shown !== "code" ? shown : "bot";
  const shelf = useView((s) => s.shelf);
  const blockers = exportBlockers(useDerived(), useChecks());
  const page = tab !== "bot" && tab !== "code";
  const onGo = (t: Tab) => {
    setTab(t);
    // Its shape is changed in Adjust.
    if (t === "bot") setView({ drawer: "adjust" });
  };
  return (
    <div className="bot-tabs">
      <RobotStage covered={tab !== "bot" || shelf} />
      {tab === "bot" && !shelf && <Drawer />}
      {tab === "code" && (
        <div role="region" id="panel-code" aria-label={TAB_LABEL.code} className="mk-code" tabIndex={0}>
          <CodeStep />
        </div>
      )}
      {page && (
        <div className="mk-page">
          <div className="mk-page-head">
            <Back onClick={() => look(false)} />
            <TabStrip />
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="tabpanel page" tabIndex={0} key={tab}>
            {(tab === "behavior" || tab === "export") && <DeviceNote />}
            {tab === "parts" && <PartsStep />}
            {tab === "wiring" && <WireStep />}
            {tab === "export" && <ExportStep blockers={blockers} onGo={onGo} onStartGuide={onStartGuide} />}
            <ExtTabPanel tab={tab} onGo={onGo} />
          </div>
        </div>
      )}
      {shelf && tab === "bot" && (
        <div className="mk-page mk-shelf">
          <div className="mk-page-head">
            <Back onClick={() => setView({ shelf: false })} />
          </div>
          <EmptyState />
        </div>
      )}
    </div>
  );
}
