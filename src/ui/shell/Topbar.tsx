"use client";
import { useState, type ReactNode } from "react";
import { AccountButton, SyncStatus } from "@/account/AccountButton";
import { useProject } from "@/model/store";
import { slotFilled, topbarItems } from "../ext";
import { ExtBoundary, Slot } from "../ext/Slot";
import { Workshop } from "../ext/Workshop";
import { MyBots } from "../MyBots";
import { ReadinessBadge } from "../Readiness";
import { useModel, useUi } from "../state";
import { useMenu } from "./useMenu";

/**
 * The streams' top-bar items, then Workshop, then `children`. From 1280 px up they sit in the bar; below that they are
 * behind one "More" button. Renders nothing while there is no item, so the bar is as it always was.
 */
function Overflow({ children }: { children?: ReactNode }) {
  const { open, setOpen, close, box, button, list, onKeyDown } = useMenu();
  const [at, setAt] = useState({ top: 0, right: 0 });
  const items = topbarItems();
  if (!items.length && !slotFilled("workshop.section") && !children) return null;
  const toggle = () => {
    const r = button.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
    setOpen(!open);
  };
  const onPick = (e: React.MouseEvent) => {
    if (open && list.current?.contains(e.target as Node) && (e.target as Element).closest("button")) close();
  };
  return (
    <div className="topbar-ext" ref={box} data-open={open}>
      <button ref={button} className="ghost topbar-more" aria-expanded={open} aria-controls="topbar-ext-items" onClick={toggle}>
        More
      </button>
      <div
        className="topbar-ext-items"
        id="topbar-ext-items"
        ref={list}
        onClick={onPick}
        onKeyDown={onKeyDown}
        style={{ "--more-top": `${at.top}px`, "--more-right": `${at.right}px` } as React.CSSProperties}
      >
        {items.map(({ key, Item }) => (
          <ExtBoundary key={key} label={`top-bar item ${key}`}>
            <Item />
          </ExtBoundary>
        ))}
        <Workshop />
        {children}
      </div>
    </div>
  );
}

function newProject() {
  useProject.getState().newDesign();
  useModel.getState().set({ pieces: null, status: "idle" });
  const ui = useUi.getState();
  ui.setTab("bot");
  ui.setNarrowView("chat");
}

/** Home, the open project and its state, then where everything else is. On a phone all of that is behind More. */
export function Topbar({ name, hasParts, narrow }: { name: string; hasParts: boolean; narrow: boolean }) {
  const [projects, setProjects] = useState(false);
  const openProjects = () => setProjects(true);
  const rest = (
    <>
      <button className="ghost" onClick={openProjects}>
        Projects
      </button>
      <button className="ghost" onClick={newProject}>
        New project
      </button>
      <AccountButton />
    </>
  );
  return (
    <>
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
          <button className="design-name" onClick={openProjects} title={`${name} · open Projects`}>
            <span data-testid="design-name">{name}</span>
            <span aria-hidden className="caret">
              ▾
            </span>
          </button>
          {hasParts && <ReadinessBadge />}
          <Slot name="topbar.afterBadge" />
        </div>
        <div className="topbar-right">
          {!narrow && <SyncStatus />}
          <Overflow>
            {narrow && (
              <>
                {rest}
                <SyncStatus />
              </>
            )}
          </Overflow>
          {!narrow && rest}
        </div>
      </header>
      {projects && <MyBots onClose={() => setProjects(false)} />}
    </>
  );
}
