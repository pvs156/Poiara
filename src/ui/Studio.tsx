"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useProject } from "@/model/store";
import { useChat } from "@/chat/store";
import { useDerived } from "./derive";
import { useUi, useModel, modelKey, wiredKey } from "./state";
import { buildInWorker, openInWorker } from "@/geometry/client";
import { allowed, needsAccess, useAccess } from "@/account/access";
import { AccessHost } from "@/account/AccessDialog";
import { useAccountSync } from "@/account/useAccountSync";
import { GuidePlayer } from "./guide/GuidePlayer";
import { ChatPanel } from "./workspace/ChatPanel";
import { BotTabs } from "./workspace/BotTabs";
import { mounts } from "./ext";
import { ExtBoundary } from "./ext/Slot";
import { WorkshopDialog } from "./ext/Workshop";
import { useShownTab } from "./shell/TabNav";
import { Topbar } from "./shell/Topbar";
import { roomOf } from "./make/room";
import { useDesignName } from "./make/useDesignName";
import { useView } from "./make/view";
import "./make/make.css";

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
  const project = useProject((s) => s.project);
  const setMode = useUi((s) => s.setMode);
  const openId = useProject((s) => s.openId);
  const chatCount = useChat((s) => s.byDesign[openId]?.length ?? 0);
  const name = useDesignName();
  useExistingDesignNote(name);
  const hasParts = project.parts.length > 0;
  const startGuide = () => allowed() && setMode("guide");
  const empty = !hasParts && chatCount === 0;
  const tab = useShownTab();
  const shelf = useView((s) => s.shelf);
  // The greeting, a page of details and the ready designs each have a heading of their own.
  const headed = empty || shelf || (tab !== "bot" && tab !== "code");
  const { room, tone, toneInk } = roomOf(project.shell.params.color);
  return (
    <div className="studio ws" style={{ "--room": room, "--tone": tone, "--tone-ink": toneInk } as CSSProperties}>
      <Topbar name={name} hasParts={hasParts} onStartGuide={startGuide} />
      {!headed && <h1 className="mk-unseen">{name}</h1>}
      <aside className="chat-pane" aria-label="Chat with Poiara">
        <ChatPanel empty={empty} onGuide={startGuide} />
      </aside>
      <main className="bot-pane">
        <BotTabs onStartGuide={startGuide} />
      </main>
    </div>
  );
}

export function Studio() {
  useModelBuilder();
  useWirePlanner();
  useAccountSync();
  const { mode, setMode } = useUi();
  const locked = useAccess((s) => needsAccess(s.plan));
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  if (!hydrated) return <div className="boot">Loading Poiara…</div>;
  return (
    <>
      <Mounts />
      <WorkshopDialog />
      <AccessHost />
      {mode === "guide" && !locked ? <GuidePlayer onExit={() => setMode("design")} /> : <Workspace />}
    </>
  );
}
