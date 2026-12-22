"use client";
import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useProject } from "@/model/store";
import { useChat, type ChatMessage } from "@/chat/store";
import { canUndo, confirmPending, isFirstMessage, OFFLINE_NOTE, sendChat, startChat, undo } from "@/chat/send";
import { IntakeDraftSchema } from "@/intake/draft";
import { ChatIntake } from "../intake/IntakeCard";
import { useUi } from "../state";
import { Degraded } from "./Degraded";
import { Progress, useWorkStep } from "./Progress";
import { ReplyButtons } from "./ReplyButtons";
import { setDraft, useDrafts } from "./drafts";
import { trackWork, useWork, workOf } from "./work";

/** The starter chips: the old Describe step's example sentences. */
export const STARTERS = [
  "A cute desk robot that shows the time, reminds me of things and nods when it's time",
  "A retro TV desk clock with a face that blinks",
  "A little reminder buddy that beeps and has a button to dismiss",
];

export const UNDO_GONE = "Undo isn't available after later changes.";
const NO_MESSAGES: ChatMessage[] = [];

/** Our own fixed copy only (system notes): *words* become <em>. Everything else is plain text. */
export function withEmphasis(text: string): ReactNode {
  return text.split(/(\*[^*]+\*)/g).map((part, i) =>
    part.startsWith("*") && part.endsWith("*") && part.length > 2 ? <em key={i}>{part.slice(1, -1)}</em> : <Fragment key={i}>{part}</Fragment>,
  );
}

/** The person's message. The first one on an empty design starts it, or opens the requirements card (startChat). */
export async function send(text: string): Promise<void> {
  const message = text.trim();
  if (!message) return;
  await trackWork(() => (isFirstMessage(message) ? startChat(message) : sendChat(message)));
}

function Notes({ m, onSeeIt }: { m: ChatMessage; onSeeIt: () => void }) {
  // re-render when the design changes, so Undo goes away
  useProject((s) => s.rev);
  useProject((s) => s.openId);
  if (!m.notes?.length && !m.refused?.length && !m.undoId) return null;
  const undoable = m.undoId ? canUndo(m.undoId) : false;
  return (
    <div className="msg-notes">
      {m.notes?.length ? (
        <ul className="change-notes" aria-label="Changes">
          {m.notes.map((n, i) => (
            <li key={i}>
              <span aria-hidden className="tick">
                ✓
              </span>
              {n}
            </li>
          ))}
        </ul>
      ) : null}
      {m.refused?.length ? (
        <ul className="refused-notes" aria-label="Couldn't do" role="alert">
          {m.refused.map((n, i) => (
            <li key={i}>
              <span aria-hidden className="cross">
                ✕
              </span>
              {n}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="msg-actions">
        {m.undoId &&
          (undoable ? (
            <button className="msg-btn" onClick={() => undo(m.undoId!)}>
              Undo
            </button>
          ) : (
            <span className="undo-gone">{UNDO_GONE}</span>
          ))}
        <button className="msg-btn see-it" onClick={onSeeIt}>
          See it
        </button>
      </div>
    </div>
  );
}

function Message({ m, onSeeIt, latest, busy }: { m: ChatMessage; onSeeIt: () => void; latest: boolean; busy: boolean }) {
  if (m.role === "system")
    return (
      <li className="msg system">
        {withEmphasis(m.text)}
      </li>
    );
  const text = m.text.trim() || (m.notes?.length || m.refused?.length ? "" : "…");
  return (
    <li className={`msg ${m.role}`}>
      {text && <p className="msg-text">{text}</p>}
      {m.role === "assistant" && m.actions && <ReplyButtons actions={m.actions} latest={latest} busy={busy} />}
      {m.role === "assistant" && <Notes m={m} onSeeIt={onSeeIt} />}
      {m.pending && (
        <div className="msg-actions">
          <button className="msg-btn strong" onClick={() => confirmPending(m.id, true)}>
            Yes, change it
          </button>
          <button className="msg-btn" onClick={() => confirmPending(m.id, false)}>
            No, leave it
          </button>
        </div>
      )}
    </li>
  );
}

/** The requirements card under a message. A stored card this build can't read is left out. */
function CardOf({ m, designId, onDescribe }: { m: ChatMessage; designId: string; onDescribe: () => void }) {
  const draft = useMemo(() => (m.intake ? IntakeDraftSchema.safeParse(m.intake).data : undefined), [m.intake]);
  if (!draft) return null;
  return <ChatIntake draft={draft} onChange={(intake) => useChat.getState().update(designId, m.id, { intake })} onDescribe={onDescribe} />;
}

export function ChatPanel({ empty }: { empty: boolean }) {
  const openId = useProject((s) => s.openId);
  const messages = useChat((s) => s.byDesign[openId] ?? NO_MESSAGES);
  const { setChatOpen, setNarrowView, setTab } = useUi();
  // Both in a store, by project, so they hold while the panel is folded away or another project is open.
  const draft = useDrafts((s) => s.byDesign[openId] ?? "");
  const busy = useWork((s) => workOf(s, openId)?.phase === "asking");
  const step = useWorkStep();
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, step]);

  // grow the composer with its text, up to a few lines
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const go = async (text: string) => {
    if (busy || !text.trim()) return;
    setDraft(openId, "");
    try {
      await send(text);
    } finally {
      if (useProject.getState().openId === openId) box.current?.focus();
    }
  };
  const seeIt = () => {
    setTab("bot");
    setNarrowView("bot");
  };

  const lastSaid = messages.findLastIndex((m) => m.role === "user");
  const lastReply = messages.findLastIndex((m) => m.role === "assistant");

  return (
    <div className="chat">
      <div className="chat-head">
        <h2 className="chat-title">Chat</h2>
        <button className="icon-btn collapse" aria-label="Collapse chat" title="Collapse chat" onClick={() => setChatOpen(false)}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
            <path d="M12.5 5 7.5 10l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="Chat">
        <ul className="msgs">
          {empty && messages.length === 0 && <li className="msg assistant intro">Tell me what your bot should do. I&apos;ll pick its parts and a body you can print.</li>}
          {messages.map((m, i) => (
            <Fragment key={m.id}>
              <Message m={m} onSeeIt={seeIt} latest={i === lastReply} busy={busy} />
              {m.role === "system" && m.text === OFFLINE_NOTE && lastSaid >= 0 && i > lastSaid && <Degraded message={messages[lastSaid].text} busy={busy} onRetry={() => void send(messages[lastSaid].text)} />}
              <CardOf m={m} designId={openId} onDescribe={() => box.current?.focus()} />
            </Fragment>
          ))}
          {step && (
            <li className={`msg assistant ${busy ? "thinking" : "pr-building"}`}>
              <Progress step={step} />
            </li>
          )}
        </ul>
        {empty && messages.length === 0 && (
          <div className="starters" role="group" aria-label="Try one of these">
            {STARTERS.map((s) => (
              <button key={s} className="starter" onClick={() => go(s)}>
                {s}
              </button>
            ))}
            {/* On a phone the ready designs are on the other side of the view switch; wider screens show both sides. */}
            <button className="msg-btn starters-library" onClick={() => setNarrowView("bot")}>
              Or start from a ready design
            </button>
          </div>
        )}
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void go(draft);
        }}
      >
        <textarea
          ref={box}
          rows={1}
          aria-label="Message Poiara"
          placeholder="Ask or change something…"
          value={draft}
          onChange={(e) => setDraft(openId, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void go(draft);
            }
          }}
        />
        <button type="submit" className="send" aria-label="Send" disabled={busy || !draft.trim()}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
            <path d="M10 15.5v-11M5 9l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </form>
    </div>
  );
}
