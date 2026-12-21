"use client";
import { useEffect, useRef, useState } from "react";
import { useProject } from "@/model/store";
import { useChat } from "@/chat/store";
import { useDerived } from "./derive";
import { useUi, useModel } from "./state";
import { buildInWorker } from "@/geometry/client";
import { GuidePlayer } from "./guide/GuidePlayer";
import { MyBots } from "./MyBots";
import { AccountButton, SyncStatus } from "@/account/AccountButton";
import { useAccountSync } from "@/account/useAccountSync";
import { ChatPanel } from "./workspace/ChatPanel";
import { BotTabs } from "./workspace/BotTabs";
import { ReadinessBadge } from "./Readiness";
import { EmptyState } from "./workspace/EmptyState";

/** Rebuild the printable model whenever the shape or parts change and the shape is valid. */
function useModelBuilder() {
  const { project, issues } = useDerived();
  const set = useModel((s) => s.set);
  const latest = useRef(0);
  const key = JSON.stringify([project.parts, project.shell, project.layout]);
  useEffect(() => {
    if (!project.parts.length || issues.length) return;
    const id = ++latest.current;
    const t = setTimeout(() => {
      set({ status: "building" });
      buildInWorker(project)
        .then((pieces) => {
          if (id === latest.current) set({ pieces, status: "ready", error: undefined });
        })
        .catch((e: Error) => {
          if (id === latest.current) set({ status: "error", error: e.message });
        });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, issues.length]);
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
    if (!hasParts || count > 0) return;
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
        </div>
        <div className="topbar-right">
          <SyncStatus />
          <button className="ghost" onClick={() => setMode("guide")} disabled={!d.project.parts.length}>
            Build guide
          </button>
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
  if (mode === "guide") return <GuidePlayer onExit={() => setMode("design")} />;
  return <Workspace />;
}
