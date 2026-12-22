"use client";
import { useEffect, useRef, useState } from "react";
import { designsApi, SignedOutError } from "@/account/api";
import { freshen } from "@/account/sync";
import { useAccount } from "@/account/useAccount";
import { claimBlank, startProject } from "@/landing/start";
import { displayName, upsertDesigns } from "@/model/designs";
import { useProject } from "@/model/store";
import { InstalledOn } from "./shell/ProjectDevices";
import { useModel, useUi } from "./state";

/** Open the design on its Bot tab with nothing built yet. */
function startAt0() {
  useUi.getState().setTab("bot");
  useModel.getState().set({ pieces: null, status: "idle" });
}

/** Signed in: opening a design takes the account's copy when it moved on and this browser has no edits. */
async function takeNewer(id: string) {
  if (useAccount.getState().status !== "signedIn") return;
  const d = useProject.getState().designs.find((x) => x.id === id);
  if (!d) return;
  try {
    const fresh = await freshen(d, designsApi);
    const live = useProject.getState();
    const now = live.designs.find((x) => x.id === id);
    if (fresh !== d && now && now.updatedAt === d.updatedAt) live.apply(upsertDesigns({ designs: live.designs, openId: live.openId }, [fresh]));
  } catch (e) {
    if (e instanceof SignedOutError) useAccount.getState().ended();
  }
}

/** Signed in: deleting a design deletes the account's copy too. */
async function removeRemote(id: string) {
  if (useAccount.getState().status !== "signedIn") return;
  try {
    await designsApi.remove(id);
  } catch (e) {
    if (e instanceof SignedOutError) useAccount.getState().ended();
  }
}

/** "Projects": every design kept in this browser (and, signed in, the account). */
export function MyBots({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  /** What had the focus before the dialog took it. */
  const opener = useRef<Element | null>(null);
  const designs = useProject((s) => s.designs);
  const openId = useProject((s) => s.openId);
  const signedIn = useAccount((s) => s.status === "signedIn");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const d = ref.current;
    opener.current ??= document.activeElement;
    if (d && !d.open) d.showModal();
    // It is taken out of the page while open, and then the browser gives the focus to nothing.
    return () => (opener.current as HTMLElement | null)?.focus();
  }, []);

  const sorted = [...designs].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const open = (id: string) => {
    if (id !== openId) {
      useProject.getState().open(id);
      startAt0();
      void takeNewer(id);
    }
    onClose();
  };

  return (
    <dialog ref={ref} className="sheet" aria-labelledby="mybots-title" onClose={onClose} onCancel={onClose}>
      <div className="sheet-head">
        <h2 id="mybots-title">Projects</h2>
        <button
          className="primary"
          onClick={() => {
            startProject("new");
            onClose();
          }}
        >
          New
        </button>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <p className="note">{signedIn ? "Your bot designs, saved in this browser and in your account." : "Your bot designs, saved in this browser only. Sign in to have them on your other computers."} Their saved versions stay in this browser.</p>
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
              <span className="bot-actions hist-bot-actions">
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
                <button className="ghost" onClick={() => useProject.getState().duplicate(d.id)}>
                  Duplicate
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    if (!confirm(`Delete "${name}" and its saved versions? This can't be undone.`)) return;
                    const wasOpen = d.id === useProject.getState().openId;
                    useProject.getState().remove(d.id);
                    if (d.baseUpdatedAt !== null) void removeRemote(d.id);
                    if (wasOpen) startAt0();
                    if (designs.length === 1) claimBlank(useProject.getState().openId); // the last one: a blank one took its place
                  }}
                >
                  Delete
                </button>
              </span>
              <InstalledOn design={d} />
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}
