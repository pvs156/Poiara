"use client";
import { useEffect, useRef, useState } from "react";
import { useProject } from "@/model/store";
import { useChat } from "@/chat/store";
import { useDerived } from "./derive";
import { useUi, useModel, modelKey, wiredKey } from "./state";
import { buildInWorker, openInWorker } from "@/geometry/client";
import { displayName } from "@/model/designs";
import { useAccountSync } from "@/account/useAccountSync";
import { GuidePlayer } from "./guide/GuidePlayer";
import { ChatPanel } from "./workspace/ChatPanel";
import { BotTabs } from "./workspace/BotTabs";
import { EmptyState } from "./workspace/EmptyState";
import { mounts } from "./ext";
import { ExtBoundary } from "./ext/Slot";
import { WorkshopDialog } from "./ext/Workshop";
import { PhoneBar } from "./shell/TabNav";
import { Topbar } from "./shell/Topbar";
import { useNarrow } from "./shell/useNarrow";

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

/** Once the model is ready: plans every wire's way through this body, and cuts it open to show them. */
function useWirePlanner() {
  const { project, issues } = useDerived();
  const ready = useModel((s) => s.status === "ready" && s.builtKey === modelKey(project));
  const key = wiredKey(project);
  useEffect(() => {
    if (!ready || !project.parts.length || issues.length || useModel.getState().openedKey === key) return;
    let live = true;
    openInWorker(project)
      .then((opened) => live && useModel.getState().set({ opened, openedKey: key }))
      .catch(() => {}); // a newer design is being built, or the open view just stays away
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, issues.length]);
}

/** What the header and the existing-design note call the open design. */
function useDesignName(): string {
  return useProject((s) => {
    const d = s.designs.find((x) => x.id === s.openId);
    return (d ? displayName(d) : "Untitled bot").replace(/\*/g, "");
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
  const { chatOpen, setChatOpen, narrowView, setMode } = useUi();
  const openId = useProject((s) => s.openId);
  const chatCount = useChat((s) => s.byDesign[openId]?.length ?? 0);
  const name = useDesignName();
  useExistingDesignNote(name);
  const hasParts = d.project.parts.length > 0;
  const empty = !hasParts && chatCount === 0;
  const startGuide = () => setMode("guide");

  return (
    <div className="studio ws" data-chat={chatOpen || narrow ? "open" : "closed"} data-view={narrowView}>
      <Topbar name={name} hasParts={hasParts} narrow={narrow} />
      {narrow && <PhoneBar empty={empty} hasParts={hasParts} onStartGuide={startGuide} />}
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
      <main className="bot-pane">{empty ? <EmptyState styleId={d.project.shell.styleId} /> : <BotTabs narrow={narrow} onStartGuide={startGuide} />}</main>
    </div>
  );
}

export function Studio() {
  useModelBuilder();
  useWirePlanner();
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
