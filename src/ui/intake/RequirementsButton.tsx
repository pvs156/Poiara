"use client";
import { useState } from "react";
import { openDraft } from "@/intake/draft";
import type { RequirementsResult } from "@/chat/send";
import { Sheet } from "../ext/TopbarDialogButton";
import { useUi } from "../state";
import { IntakeCard } from "./IntakeCard";

function RequirementsSheet({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState(() => openDraft());
  const saved = (r: RequirementsResult) => {
    onClose();
    if (r.status !== "asked") return;
    // A built bot asks in the chat before it changes: show it.
    const ui = useUi.getState();
    ui.setChatOpen(true);
    ui.setNarrowView("chat");
  };
  return (
    <div className="intake-sheet">
      <IntakeCard draft={draft} onChange={setDraft} onSaved={saved} onClose={onClose} closeLabel="Cancel" />
    </div>
  );
}

/** In Adjust: opens the requirements summary with the stored answers. */
export function RequirementsButton() {
  const [open, setOpen] = useState(false);
  return (
    <div className="intake-open">
      <button className="secondary" onClick={() => setOpen(true)}>
        Requirements
      </button>
      <small className="note">What it must do, your budget, tools and Wi-Fi.</small>
      {open && <Sheet title="Requirements" Dialog={RequirementsSheet} onClose={() => setOpen(false)} />}
    </div>
  );
}
