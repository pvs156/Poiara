"use client";
import { useEffect } from "react";
import { useProject } from "@/model/store";
import { useUi } from "../state";
import { stepHistory } from "./actions";

const WAYS = [
  { way: "undo", word: "Undo", keys: "Ctrl+Z or ⌘Z", icon: "M7.5 4 4 7.5 7.5 11M4.5 7.5h7a4.5 4.5 0 0 1 0 9H8" },
  { way: "redo", word: "Redo", keys: "Ctrl+Shift+Z or ⇧⌘Z", icon: "M12.5 4 16 7.5 12.5 11M15.5 7.5h-7a4.5 4.5 0 0 0 0 9H12" },
] as const;

/** Undo and Redo for the open design: icons in the top bar, words in its "More" menu. */
export function UndoRedo() {
  const undo = useProject((s) => (s.past[s.openId]?.length ?? 0) > 0);
  const redo = useProject((s) => (s.future[s.openId]?.length ?? 0) > 0);
  return (
    <div className="hist-steps" role="group" aria-label="Design changes">
      {WAYS.map(({ way, word, keys, icon }) => (
        <button key={way} className="ghost hist-step" aria-label={word} title={`${word} the last change (${keys})`} disabled={!(way === "undo" ? undo : redo)} onClick={() => stepHistory(way)}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
            <path d={icon} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="hist-word" aria-hidden>
            {word}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Inputs where the browser's own undo belongs to what is being typed. */
const NOT_TYPED = ["range", "color", "checkbox", "radio", "button", "submit", "reset", "file"];
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TYPED.includes(target.type);
  return target instanceof HTMLTextAreaElement || target.isContentEditable;
}

/** Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z on the design screen. Not while typing, with a dialog open, or in the build guide. */
export function HistoryKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return;
      if (isTyping(e.target) || useUi.getState().mode !== "design" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      stepHistory(e.shiftKey ? "redo" : "undo");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
