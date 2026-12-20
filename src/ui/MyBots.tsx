"use client";
import { useEffect, useRef, useState } from "react";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { useModel, useUi } from "./state";

/** Open the design tool at its first step with nothing built yet. */
function startAt0() {
  useUi.getState().setStep(0);
  useModel.getState().set({ pieces: null, status: "idle" });
}

/** "My bots": every design kept in this browser (and, signed in, the account). */
export function MyBots({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const designs = useProject((s) => s.designs);
  const openId = useProject((s) => s.openId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const sorted = [...designs].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const open = (id: string) => {
    if (id !== openId) {
      useProject.getState().open(id);
      startAt0();
    }
    onClose();
  };

  return (
    <dialog ref={ref} className="sheet" aria-labelledby="mybots-title" onClose={onClose} onCancel={onClose}>
      <div className="sheet-head">
        <h2 id="mybots-title">My bots</h2>
        <button
          className="primary"
          onClick={() => {
            useProject.getState().newDesign();
            startAt0();
            onClose();
          }}
        >
          New
        </button>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <ul className="bots">
        {sorted.map((d) => {
          const name = displayName(d);
          return (
            <li key={d.id} className={d.id === openId ? "bot open" : "bot"}>
              {renaming === d.id ? (
                <input
                  className="bot-name"
                  aria-label={`New name for ${name}`}
                  value={draft}
                  maxLength={80}
                  autoFocus
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      useProject.getState().rename(d.id, draft);
                      setRenaming(null);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      setRenaming(null);
                    }
                  }}
                  onBlur={() => setRenaming(null)}
                />
              ) : (
                <span className="bot-name">{name}</span>
              )}
              {d.id === openId && <span className="bot-badge">Open now</span>}
              <span className="bot-actions">
                <button className="secondary" onClick={() => open(d.id)}>
                  Open
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    setDraft(name);
                    setRenaming(d.id);
                  }}
                >
                  Rename
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    if (!confirm(`Delete "${name}"? This can't be undone.`)) return;
                    const wasOpen = d.id === useProject.getState().openId;
                    useProject.getState().remove(d.id);
                    if (wasOpen) startAt0();
                  }}
                >
                  Delete
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}
