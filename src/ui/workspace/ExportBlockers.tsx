"use client";
import { TAB_LABEL, type Tab } from "../state";
import { FixButton } from "../check/FixButton";
import type { Blocker } from "./blockers";

/** What stops the export, each with a way to the tab that fixes it. */
export function ExportBlockers({ blockers, onGo }: { blockers: Blocker[]; onGo: (t: Tab) => void }) {
  if (!blockers.length) return null;
  return (
    <div className="blockers" role="region" aria-labelledby="blockers-title">
      <h2 id="blockers-title">Before you export</h2>
      <ul aria-label="Before you export">
        {blockers.map((b) => (
          <li key={b.text}>
            <span>{b.text}</span>
            {b.fix ? (
              <FixButton fix={b.fix} onGo={onGo} onApplied={() => {}} />
            ) : (
              <button className="msg-btn" onClick={() => onGo(b.tab)}>
                Fix on {TAB_LABEL[b.tab]}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
