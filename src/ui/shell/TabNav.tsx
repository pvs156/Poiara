"use client";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { useDerived } from "../derive";
import { visibleTabs } from "../ext";
import { useChecks } from "../ext/useChecks";
import { groupOf, TAB_GROUPS, TAB_LABEL, useUi, type Tab } from "../state";
import { exportBlockers } from "../workspace/blockers";
import { useMenu } from "./useMenu";

/** The tabs that show, in the order of the three steps. */
export const orderedTabs = (): Tab[] => {
  const shown = visibleTabs();
  return TAB_GROUPS.flatMap((g) => g.tabs.filter((t) => shown.includes(t)));
};

/** The tab on show: a saved tab nobody fills falls back to Bot. */
export function useShownTab(): Tab {
  const saved = useUi((s) => s.tab);
  return visibleTabs().includes(saved) ? saved : "bot";
}

/**
 * The tabs, under Preview, Prepare and Build. `vertical`: the phone's list, where the arrow keys only move the focus
 * (the menu does that) and a press chooses. The step names are not tabs: each tab is described by its own.
 */
function Tabs({ tab, onPick, vertical = false }: { tab: Tab; onPick: (t: Tab) => void; vertical?: boolean }) {
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const blocked = exportBlockers(useDerived(), useChecks()).length > 0;
  const tabs = orderedTabs();
  // The strip can be wider than a small window: the current tab is always the one in view.
  useEffect(() => {
    if (!vertical) refs.current[tab]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [tab, vertical]);
  const onKey = (e: KeyboardEvent) => {
    const i = tabs.indexOf(tab);
    const n = tabs.length;
    const to = { ArrowRight: tabs[(i + 1) % n], ArrowLeft: tabs[(i - 1 + n) % n], Home: tabs[0], End: tabs[n - 1] }[e.key];
    if (!to) return;
    e.preventDefault();
    onPick(to);
    refs.current[to]?.focus();
  };
  return (
    <div className="tablist" role="tablist" aria-label="Your bot" aria-orientation={vertical ? "vertical" : undefined} onKeyDown={vertical ? undefined : onKey}>
      {TAB_GROUPS.map((g) => (
        <div key={g.id} role="presentation" className={groupOf(tab) === g ? "tab-group on" : "tab-group"}>
          <span className="tab-step" id={`step-${g.id}`} aria-hidden>
            {g.label}
          </span>
          <div role="presentation" className="tab-row">
            {g.tabs
              .filter((t) => tabs.includes(t))
              .map((t) => (
                <button
                  key={t}
                  ref={(el) => {
                    refs.current[t] = el;
                  }}
                  role="tab"
                  id={`tab-${t}`}
                  aria-selected={tab === t}
                  aria-controls={`panel-${t}`}
                  aria-describedby={`step-${g.id}`}
                  tabIndex={tab === t ? 0 : -1}
                  className={tab === t ? "tab on" : "tab"}
                  onClick={() => onPick(t)}
                >
                  {TAB_LABEL[t]}
                  {t === "export" && blocked && <span className="tab-dot" aria-hidden title="Something to fix before export" />}
                </button>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The last thing in Build: a screen of its own, so a button and not a tab. */
function GuideButton({ onStart, className }: { onStart: () => void; className: string }) {
  const ready = useDerived().project.parts.length > 0;
  return (
    <button className={className} disabled={!ready} onClick={onStart}>
      Build guide
    </button>
  );
}

/** From 640 px up: one strip over the bot. */
export function TabStrip({ onStartGuide }: { onStartGuide: () => void }) {
  const tab = useShownTab();
  return (
    <div className="tabbar">
      <Tabs tab={tab} onPick={useUi.getState().setTab} />
      <GuideButton className="tab tab-guide" onStart={onStartGuide} />
    </div>
  );
}

/** Where the work goes next: Preview, then Prepare, then Build, then the guide. */
function nextOf(tab: Tab, inChat: boolean): { label: string; tab: Tab | null } {
  if (inChat) return { label: "Preview", tab: "bot" };
  const step = groupOf(tab).id;
  return step === "preview" ? { label: "Prepare", tab: "parts" } : step === "prepare" ? { label: "Build", tab: "export" } : { label: "Build guide", tab: null };
}

/** On a phone: the chat, the panel that is open (it opens the list of all of them), and the next step. */
export function PhoneBar({ empty, hasParts, onStartGuide }: { empty: boolean; hasParts: boolean; onStartGuide: () => void }) {
  const tab = useShownTab();
  const { narrowView: view, setNarrowView: setView, setTab } = useUi();
  const { open, setOpen, close, box, button, list, onKeyDown } = useMenu();
  const go = (t: Tab) => {
    setTab(t);
    setView("bot");
  };
  const next = nextOf(tab, view === "chat");
  const seg = (on: boolean) => (on ? "seg on" : "seg");
  return (
    <div className="view-switch" role="group" aria-label="View">
      <button className={seg(view === "chat")} aria-pressed={view === "chat"} onClick={() => setView("chat")}>
        Chat
      </button>
      {empty ? (
        <button className={seg(view === "bot")} aria-pressed={view === "bot"} onClick={() => setView("bot")}>
          Bot
        </button>
      ) : (
        <div className="panel-pick" ref={box}>
          <button ref={button} className={seg(view === "bot")} aria-pressed={view === "bot"} aria-expanded={open} aria-controls="panel-menu" onClick={() => setOpen(!open)}>
            <span className="panel-step">{groupOf(tab).label}: </span>
            {TAB_LABEL[tab]}
            <span aria-hidden className="caret">
              ▾
            </span>
          </button>
          <div id="panel-menu" className="panel-menu" ref={list} hidden={!open} onKeyDown={onKeyDown}>
            <Tabs
              vertical
              tab={tab}
              onPick={(t) => {
                go(t);
                close();
              }}
            />
            <GuideButton className="tab tab-guide" onStart={onStartGuide} />
          </div>
        </div>
      )}
      {hasParts && (
        <button className="next-step" onClick={() => (next.tab ? go(next.tab) : onStartGuide())}>
          <span className="next-word">Next: </span>
          {next.label}
          <span aria-hidden> →</span>
        </button>
      )}
    </div>
  );
}
