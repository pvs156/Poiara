"use client";
import { useEffect, useRef, useState } from "react";
import { useProject } from "@/model/store";
import { useChat } from "@/chat/store";
import { useDerived } from "./derive";
import { useUi, useModel, modelKey } from "./state";
import { buildInWorker } from "@/geometry/client";
import { GuidePlayer } from "./guide/GuidePlayer";
import { MyBots } from "./MyBots";
import { AccountButton, SyncStatus } from "@/account/AccountButton";
import { useAccountSync } from "@/account/useAccountSync";
import { ChatPanel } from "./workspace/ChatPanel";
import { BotTabs } from "./workspace/BotTabs";
import { ReadinessBadge } from "./Readiness";
import { EmptyState } from "./workspace/EmptyState";
import { mounts, slotFilled, topbarItems } from "./ext";
import { ExtBoundary, Slot } from "./ext/Slot";
import { Workshop, WorkshopDialog } from "./ext/Workshop";

/** Rebuild the printable model whenever the shape or parts change, or another design opens, and the shape is valid. */
function useModelBuilder() {
  const { project, issues } = useDerived();
  const set = useModel((s) => s.set);
  const latest = useRef(0);
  const key = modelKey(project);
  // Two designs can have the same key: opening the other one clears the model, so it must start a build too.
  const openId = useProject((s) => s.openId);
  useEffect(() => {
    if (!project.parts.length || issues.length) return;
    const id = ++latest.current;
    // The model on show can already be this design's (the same template opened again): keep it.
    const shown = useModel.getState();
    if (shown.pieces && shown.builtKey === key) {
      if (shown.status !== "ready") set({ status: "ready", error: undefined });
      return;
    }
    const t = setTimeout(() => {
      set({ status: "building" });
      buildInWorker(project)
        .then((pieces) => {
          if (id === latest.current) set({ pieces, builtKey: key, status: "ready", error: undefined });
        })
        .catch((e: Error) => {
          if (id === latest.current) set({ status: "error", error: e.message });
        });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, issues.length, openId]);
}

/** What the header and the existing-design note call the open design. */
function useDesignName(): string {
  return useProject((s) => {
    const d = s.designs.find((x) => x.id === s.openId);
    return (d?.name || d?.doc.prompt.trim() || "Untitled bot").replace(/\*/g, "");
  });
}

/** A design that already has parts and no chat starts its chat with a note naming it. */
function useExistingDesignNote(name: string) {
  const openId = useProject((s) => s.openId);
  const hasParts = useProject((s) => s.project.parts.length > 0);
  const count = useChat((s) => s.byDesign[openId]?.length ?? 0);
  useEffect(() => {
    // Read the chat as it is now, not as it was at render: React's development mode runs this effect twice.
    if (!hasParts || count > 0 || useChat.getState().byDesign[openId]?.length) return;
    useChat.getState().push(openId, { id: crypto.randomUUID(), role: "system", text: `This is *${name}*. Ask me to change it or ask about it.` });
  }, [openId, hasParts, count, name]);
}

/** Below 640 px (phones) the workspace shows one side at a time. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 639px)");
    const on = () => setNarrow(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return narrow;
}

/**
 * The streams' top-bar items, then "My Workshop". From 1280 px up they sit in the bar; below that they move into one
 * "More" menu. Renders nothing while no stream has an item, so the bar is as it always was.
 */
function TopbarExt() {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState({ top: 0, right: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const items = topbarItems();
  const workshop = slotFilled("workshop.section");
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  if (!items.length && !workshop) return null;
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    // The menu is fixed to the viewport so the narrow bar's own scrolling can't clip it.
    const r = e.currentTarget.getBoundingClientRect();
    setAt({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
    setOpen(!open);
  };
  return (
    <div className="topbar-ext" ref={ref} data-open={open}>
      <button className="ghost topbar-more" aria-expanded={open} aria-controls="topbar-ext-items" onClick={toggle}>
        More
      </button>
      <div className="topbar-ext-items" id="topbar-ext-items" style={{ "--more-top": `${at.top}px`, "--more-right": `${at.right}px` } as React.CSSProperties}>
        {items.map(({ key, Item }) => (
          <ExtBoundary key={key} label={`top-bar item ${key}`}>
            <Item />
          </ExtBoundary>
        ))}
        <Workshop />
      </div>
    </div>
  );
}

/** Every stream's mount component, once, whichever screen is showing. They render nothing. */
function Mounts() {
  return (
    <>
      {mounts().map(({ id, Mount }) => (
        <ExtBoundary key={id} label={`stream ${id}'s mount`}>
          <Mount />
        </ExtBoundary>
      ))}
    </>
  );
}

function Workspace() {
  const narrow = useNarrow();
  const d = useDerived();
  const { chatOpen, setChatOpen, narrowView, setNarrowView, setMode, setTab } = useUi();
  const [showBots, setShowBots] = useState(false);
  const openId = useProject((s) => s.openId);
  const chatCount = useChat((s) => s.byDesign[openId]?.length ?? 0);
  const name = useDesignName();
  useExistingDesignNote(name);
  const empty = d.project.parts.length === 0 && chatCount === 0;

  return (
    <div className="studio ws" data-chat={chatOpen || narrow ? "open" : "closed"} data-view={narrowView}>
      <header className="topbar">
        <div className="topbar-left">
          <a className="brand" href="/" aria-label="Poiara home">
            <span className="logo" aria-hidden>
              ◐
            </span>
            <span className="brand-word">Poiara</span>
          </a>
          <span className="design-sep" aria-hidden>
            /
          </span>
          <button className="design-name" onClick={() => setShowBots(true)} title={`${name} · open My bots`}>
            <span data-testid="design-name">{name}</span>
            <span aria-hidden className="caret">
              ▾
            </span>
          </button>
          {d.project.parts.length > 0 && <ReadinessBadge />}
          <Slot name="topbar.afterBadge" />
        </div>
        <div className="topbar-right">
          <SyncStatus />
          <button className="ghost" onClick={() => setMode("guide")} disabled={!d.project.parts.length}>
            Build guide
          </button>
          <TopbarExt />
          <button className="ghost" onClick={() => setShowBots(true)}>
            My bots
          </button>
          <button
            className="ghost"
            onClick={() => {
              useProject.getState().newDesign();
              useModel.getState().set({ pieces: null, status: "idle" });
              setTab("bot");
              setNarrowView("chat");
            }}
          >
            New project
          </button>
          <AccountButton />
        </div>
      </header>
      {showBots && <MyBots onClose={() => setShowBots(false)} />}
      <div className="view-switch" role="group" aria-label="View">
        {(["chat", "bot"] as const).map((v) => (
          <button key={v} className={narrowView === v ? "seg on" : "seg"} aria-pressed={narrowView === v} onClick={() => setNarrowView(v)}>
            {v === "chat" ? "Chat" : "Bot"}
          </button>
        ))}
      </div>
      <aside className="chat-pane" aria-label="Chat with Poiara">
        {chatOpen || narrow ? (
          <ChatPanel empty={empty} />
        ) : (
          <div className="chat-rail">
            <button className="icon-btn rail-open" aria-label="Open chat" title="Open chat" onClick={() => setChatOpen(true)}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden>
                <path
                  d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        )}
      </aside>
      <main className="bot-pane">{empty ? <EmptyState styleId={d.project.shell.styleId} /> : <BotTabs onStartGuide={() => setMode("guide")} />}</main>
    </div>
  );
}

export function Studio() {
  useModelBuilder();
  useAccountSync();
  const { mode, setMode } = useUi();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  if (!hydrated) return <div className="boot">Loading Poiara…</div>;
  return (
    <>
      <Mounts />
      <WorkshopDialog />
      {mode === "guide" ? <GuidePlayer onExit={() => setMode("design")} /> : <Workspace />}
    </>
  );
}
