"use client";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { useDerived } from "../derive";
import { visibleTabs } from "../ext";
import { useChecks } from "../ext/useChecks";
import { TAB_GROUPS, TAB_LABEL, useUi, type Tab } from "../state";
import { exportBlockers } from "../workspace/blockers";

/** The robot and its code are views of their own, in the bar on top. */
const VIEWS: Tab[] = ["bot", "code"];

/** The pages with the details, in the order the work goes. */
export const detailTabs = (): Tab[] => {
  const shown = visibleTabs();
  return TAB_GROUPS.flatMap((g) => g.tabs.filter((t) => shown.includes(t) && !VIEWS.includes(t)));
};

/** The tab on show: a saved tab nobody fills falls back to the robot. */
export function useShownTab(): Tab {
  const saved = useUi((s) => s.tab);
  return visibleTabs().includes(saved) ? saved : "bot";
}

/** On top of a details page: the others, one press or arrow key away. */
export function TabStrip() {
  const tab = useShownTab();
  const setTab = useUi((s) => s.setTab);
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const blocked = exportBlockers(useDerived(), useChecks()).length > 0;
  const tabs = detailTabs();
  // The strip can be wider than a small window: the current tab is always the one in view.
  useEffect(() => void refs.current[tab]?.scrollIntoView?.({ block: "nearest", inline: "nearest" }), [tab]);
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.indexOf(tab);
    const n = tabs.length;
    const to = { ArrowRight: tabs[(i + 1) % n], ArrowLeft: tabs[(i - 1 + n) % n], Home: tabs[0], End: tabs[n - 1] }[e.key];
    if (!to) return;
    e.preventDefault();
    setTab(to);
    refs.current[to]?.focus();
  };
  return (
    <div className="tablist" role="tablist" aria-label="Details" onKeyDown={onKey}>
      {tabs.map((t) => (
        <button
          key={t}
          ref={(el) => {
            refs.current[t] = el;
          }}
          role="tab"
          id={`tab-${t}`}
          aria-selected={tab === t}
          aria-controls={`panel-${t}`}
          tabIndex={tab === t ? 0 : -1}
          className={tab === t ? "tab on" : "tab"}
          onClick={() => setTab(t)}
        >
          {TAB_LABEL[t]}
          {t === "export" && blocked && <span className="tab-dot" aria-hidden title="Something to fix before export" />}
        </button>
      ))}
    </div>
  );
}
