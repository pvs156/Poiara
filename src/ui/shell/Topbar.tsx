"use client";
import Link from "next/link";
import { useState } from "react";
import { AccountButton, SyncStatus } from "@/account/AccountButton";
import { guideTicks } from "@/commission/checks";
import type { Doing } from "@/help/answers";
import { Logo } from "@/landing/Logo";
import { startProject } from "@/landing/start";
import { useProject } from "@/model/store";
import type { StreamId } from "@/model/v1/streams";
import { topbarItems } from "../ext";
import { ExtBoundary, Slot } from "../ext/Slot";
import { Workshop } from "../ext/Workshop";
import { HelpButton } from "../help/Help";
import { buildAt, isAlive } from "../make/build";
import { look, setView, startBuilding, useView } from "../make/view";
import { MyBots } from "../MyBots";
import { ReadinessBadge } from "../Readiness";
import { TAB_LABEL, useUi } from "../state";
import { detailTabs, useShownTab } from "./TabNav";
import { useMenu } from "./useMenu";

/** The streams whose menu items are about the open robot: its undo, redo and history. */
const OF_ROBOT: StreamId[] = ["b"];
const item = ({ key, Item }: ReturnType<typeof topbarItems>[number]) => (
  <ExtBoundary key={key} label={`top-bar item ${key}`}>
    <Item />
  </ExtBoundary>
);

/** Everything that is not the conversation or the robot, behind one button. */
function More({ hasParts, doing, onProjects, onGuide }: { hasParts: boolean; /** What the building step in hand is for. */ doing?: Doing; onProjects: () => void; onGuide: () => void }) {
  const { open, setOpen, close, box, button, list, onKeyDown } = useMenu();
  const setTab = useUi((s) => s.setTab);
  const drawer = (which: "summary" | "adjust") => {
    setTab("bot");
    setView({ drawer: which, shelf: false });
  };
  const onPick = (e: React.MouseEvent) => {
    const at = e.target as Element;
    // The template's label opens its own note here, so the menu stays.
    if (open && list.current?.contains(at) && at.closest("button") && !at.closest("[data-stays]")) close();
  };
  return (
    <div className="topbar-ext" ref={box} data-open={open}>
      <button ref={button} className="ghost topbar-more" aria-expanded={open} aria-controls="topbar-ext-items" onClick={() => setOpen(!open)}>
        More
      </button>
      {/* Hidden by CSS, not taken away: some of its items keep a dialog open after the menu has closed. */}
      <div className="topbar-ext-items" id="topbar-ext-items" ref={list} onClick={onPick} onKeyDown={onKeyDown}>
        {/* Always here: History can be open while the design it empties or fills changes. */}
        <div role="group" aria-label={hasParts ? "This robot" : "Changes"} data-group="robot">
          {hasParts && (
            <div className="mk-more-head">
              <span>This robot</span>
              <ReadinessBadge />
              <Slot name="topbar.afterBadge" />
            </div>
          )}
          <div className="mk-more-grid">
            {hasParts && (
              <>
                <button className="ghost" onClick={() => drawer("summary")}>
                  Summary
                </button>
                <button className="ghost" onClick={() => drawer("adjust")}>
                  Adjust
                </button>
                <button className="ghost" onClick={onGuide}>
                  Build guide
                </button>
              </>
            )}
            {topbarItems().filter((t) => OF_ROBOT.includes(t.id)).map(item)}
          </div>
        </div>
        {hasParts && (
          <div role="group" aria-labelledby="more-details" data-group="details">
            <div className="mk-more-head">
              <span id="more-details">Details</span>
            </div>
            <div className="mk-more-grid mk-more-small">
              {detailTabs().map((t) => (
                <button key={t} className="ghost" onClick={() => setTab(t)}>
                  {TAB_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div role="group" aria-labelledby="more-poiara">
          <div className="mk-more-head">
            <span id="more-poiara">Poiara</span>
            <SyncStatus />
          </div>
          <div className="mk-more-grid">
            <button className="ghost" onClick={onProjects}>
              Projects
            </button>
            <button className="ghost" onClick={() => startProject("new")}>
              New project
            </button>
            {topbarItems().filter((t) => !OF_ROBOT.includes(t.id)).map(item)}
            <Workshop />
            <AccountButton />
            <HelpButton doing={doing} />
          </div>
          <Link className="mk-more-link" href="/privacy" prefetch={false}>
            Privacy and terms
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Home, the open project, what to look at, and the one thing to do next. */
export function Topbar({ name, hasParts, onStartGuide }: { name: string; hasParts: boolean; onStartGuide: () => void }) {
  const [projects, setProjects] = useState(false);
  const openProjects = () => setProjects(true);
  const tab = useShownTab();
  const setTab = useUi((s) => s.setTab);
  const inside = useView((s) => s.inside);
  const openId = useProject((s) => s.openId);
  const building = useView((s) => s.building === openId);
  const project = useProject((s) => s.project);
  const begun = hasParts && guideTicks(project).size > 0;
  const alive = isAlive(project);
  const views = [
    { label: "Robot", on: tab === "bot" && !(inside && hasParts), go: () => look(false), ready: true },
    { label: "Inside", on: tab === "bot" && inside && hasParts, go: () => look(true), ready: hasParts },
    { label: "Code", on: tab === "code" && hasParts, go: () => setTab("code"), ready: hasParts },
  ];
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/" aria-label="Poiara home">
          <Logo hidden />
        </a>
        <button className="design-name" onClick={openProjects} title={`${name} · open Projects`}>
          <span data-testid="design-name">{name}</span>
        </button>
        <div className="mk-views" role="group" aria-label="View">
          {views.map((v) => (
            <button key={v.label} aria-pressed={v.on} disabled={!v.ready} onClick={v.go}>
              {v.label}
            </button>
          ))}
        </div>
        <More hasParts={hasParts} doing={hasParts && building ? buildAt(project).step.action : undefined} onProjects={openProjects} onGuide={onStartGuide} />
        <button className="mk-go" disabled={!hasParts || (building && tab === "bot") || alive} onClick={startBuilding}>
          {alive ? "Built" : building ? "Building" : begun ? "Keep building" : "Build it"}
        </button>
      </header>
      {projects && <MyBots onClose={() => setProjects(false)} />}
    </>
  );
}
