"use client";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { needsAccess, stopAsking, useAccess } from "@/account/access";
import { AccessCard } from "@/account/AccessCard";
import { openProject } from "@/landing/start";
import { useLastProject } from "@/landing/useLastProject";
import { useProject } from "@/model/store";
import { useChat, type ChatMessage } from "@/chat/store";
import { canUndo, confirmPending, isFirstMessage, OFFLINE_NOTE, sendChat, startChat, undo } from "@/chat/send";
import { IntakeDraftSchema } from "@/intake/draft";
import { ChatIntake } from "../intake/IntakeCard";
import { advance, buildAt, isAlive, isYes, works } from "../make/build";
import { Build } from "../make/BuildSteps";
import { Icon } from "../make/icons";
import { PIECE_NAME } from "../make/RobotStage";
import { DoneSteps, LiveSteps } from "../make/Steps";
import { keepVersions, pastOf, type Past } from "../make/versions";
import { sameDesign } from "@/history/version";
import { useHistory, versionsOf } from "@/stores/history";
import { restoreAsking } from "../history/actions";
import { useDesignName } from "../make/useDesignName";
import { look, setView, startBuilding, useView } from "../make/view";
import { Degraded } from "./Degraded";
import { useWorkStep } from "./Progress";
import { ReplyButtons } from "./ReplyButtons";
import { useDerived } from "../derive";
import { useChecks } from "../ext/useChecks";
import { TAB_LABEL } from "../state";
import { exportBlockers } from "./blockers";
import { openTab } from "./open";
import { setDraft, useDrafts } from "./drafts";
import { trackWork, useWork, workOf } from "./work";

/** Ways to begin, for whoever has no sentence yet. */
export const STARTERS = [
  "A cute desk robot that shows the time and reminds me of things",
  "A retro TV desk clock with a face that blinks",
  "A little reminder buddy that beeps and has a button to dismiss",
];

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

const Lines = ({ of, label, refused = false }: { of?: string[]; label: string; refused?: boolean }) =>
  of?.length ? (
    <ul className={refused ? "refused-notes" : "change-notes"} aria-label={label} role={refused ? "alert" : undefined}>
      {of.map((n, i) => (
        <li key={i}>
          <Icon of={refused ? "close" : "tick"} size={14} />
          {n}
        </li>
      ))}
    </ul>
  ) : null;

/** A change that was made: its number, what it did, and the way back to it. */
function Version({ m, n }: { m: ChatMessage; n: number }) {
  // Another design, or a change of this one, moves the buttons.
  const project = useProject((s) => s.project);
  const openId = useProject((s) => s.openId);
  const saved = useHistory((s) => versionsOf(openId, s.data).find((v) => v.id === m.versionId));
  const [said, setSaid] = useState<string | null>(null);
  const now = !!saved && !m.undone && sameDesign(saved.snapshot, project);
  const state = m.undone ? "Undone" : now ? "On show now" : null;
  return (
    <div className="mk-card mk-version">
      <span className="mk-swatch" aria-hidden>
        {n}
      </span>
      <div>
        <b>Version {n}</b>
        <Lines of={m.notes} label="Changes" />
        {state && <small>{state}</small>}
        {!saved && !canUndo(m.undoId!) && <small>This version is no longer kept.</small>}
        {said && <small role="status">{said}</small>}
      </div>
      {canUndo(m.undoId!) ? (
        <button
          className="mk-quiet-btn"
          onClick={() => {
            undo(m.undoId!);
            useChat.getState().update(openId, m.id, { undone: true });
          }}
        >
          Undo
        </button>
      ) : (
        saved &&
        !sameDesign(saved.snapshot, project) && (
          <button className="mk-quiet-btn" onClick={() => setSaid(restoreAsking(saved))}>
            Go back to this version
          </button>
        )
      )}
    </div>
  );
}

const ABOUT = /^About the (screen|head|neck|body): /;

function Message({ m, version, latest, busy, past }: { m: ChatMessage; version: number; latest: boolean; busy: boolean; past: Past | null }) {
  if (m.role === "system") return <li className="msg system">{withEmphasis(m.text)}</li>;
  const about = m.role === "user" ? m.text.match(ABOUT) : null;
  const text = (about ? m.text.slice(about[0].length) : m.text).trim() || (m.notes?.length || m.refused?.length ? "" : "…");
  return (
    <li className={`msg ${m.role}`}>
      {about && <small>About the {about[1]}</small>}
      {text && <p className="msg-text">{text}</p>}
      {m.undoId ? <Version m={m} n={version} /> : <Lines of={m.notes} label="Changes" />}
      <Lines of={m.refused} label="Couldn't do" refused />
      {m.role === "assistant" && m.actions && <ReplyButtons actions={m.actions} latest={latest} busy={busy} past={past} />}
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

/** Before the first message: what to do here, and three ways to begin. */
function Hello({ onSay }: { onSay: (text: string) => void }) {
  const last = useLastProject();
  const openId = useProject((s) => s.openId);
  return (
    <div className="mk-hello">
      <h1>What should sit on your desk?</h1>
      <p>Tell me in your own words. I’ll design it, plan the wiring and take you through building it.</p>
      <div className="starters" role="group" aria-label="Try one of these">
        {STARTERS.map((s) => (
          <button key={s} className="starter" onClick={() => onSay(s)}>
            {s}
          </button>
        ))}
      </div>
      <div className="mk-other">
        {last && last.id !== openId && (
          <button className="linkish" title={last.name} onClick={() => void openProject(last.id)}>
            Resume {last.name}
          </button>
        )}
        <button className="linkish" onClick={() => setView({ shelf: true })}>
          Start from a ready design
        </button>
      </div>
    </div>
  );
}

/** What comes after a reply: building it, or first what stops that. A shape that doesn't fit is fixed beside the picture. */
function Next() {
  const d = useDerived();
  const blockers = exportBlockers(d, useChecks());
  const [first] = blockers;
  if (first)
    return (
      <li className="msg assistant mk-stops">
        <p>{first.tab === "bot" ? "It can’t be built yet. The picture says what to fix first." : `It can’t be built yet. ${first.text}`}</p>
        {first.tab !== "bot" && (
          <button className="msg-btn strong" onClick={() => openTab(first.tab)}>
            Fix on {TAB_LABEL[first.tab]}
          </button>
        )}
      </li>
    );
  return (
    <li>
      <div className="mk-replies">
        <button className="mk-yes" onClick={startBuilding}>
          Build the real one
        </button>
      </div>
      <p className="small mk-needs">You’ll need a 3D printer, or a print service.</p>
    </li>
  );
}

export function ChatPanel({ empty, onGuide }: { empty: boolean; onGuide: () => void }) {
  const openId = useProject((s) => s.openId);
  const project = useProject((s) => s.project);
  const name = useDesignName();
  const messages = useChat((s) => s.byDesign[openId] ?? NO_MESSAGES);
  // In a store, by project, so it holds while another project is open.
  const draft = useDrafts((s) => s.byDesign[openId] ?? "");
  const busy = useWork((s) => workOf(s, openId)?.phase === "asking");
  const step = useWorkStep();
  const { picking, picked, building } = useView();
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const hasParts = project.parts.length > 0;
  const isBuilding = building === openId && hasParts;
  const asking = useAccess((s) => s.asking && needsAccess(s.plan));

  useEffect(() => {
    const el = log.current;
    if (el && messages.length) el.scrollTop = el.scrollHeight;
  }, [messages.length, step]);

  useEffect(() => keepVersions(), [messages.length, project]);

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
    // While building, "done" is about the step in hand, not about the design.
    if (isBuilding && !picked && isYes(text) && !isAlive(project)) {
      if (buildAt(project).step.action !== "test" || works(project)) advance();
      return;
    }
    stopAsking();
    setView({ picked: null, picking: false, chosen: false, shelf: false });
    try {
      await send(picked && hasParts ? `About the ${picked}: ${text.trim()}` : text);
    } finally {
      // Back to the box, unless the reader has gone somewhere else meanwhile.
      if (useProject.getState().openId === openId && (!document.activeElement || document.activeElement === document.body)) box.current?.focus();
    }
  };

  const history = useHistory((s) => s.data);
  const past = useMemo(() => pastOf(messages, openId, project, history), [messages, openId, project, history]);
  const lastSaid = messages.findLastIndex((m) => m.role === "user");
  const lastReply = messages.findLastIndex((m) => m.role === "assistant");
  let versions = 0;

  return (
    <div className="chat">
      <div className="chat-log" ref={log} role="log" aria-live="polite" aria-label="Chat" tabIndex={0}>
        {empty && messages.length === 0 && <Hello onSay={(t) => void go(t)} />}
        <ul className="msgs">
          {messages.map((m, i) => (
            <Fragment key={m.id}>
              <Message m={m} version={m.undoId ? ++versions : 0} latest={i === lastReply} busy={busy} past={past[i]} />
              {m.role === "system" && m.text === OFFLINE_NOTE && lastSaid >= 0 && i > lastSaid && <Degraded changed={messages.slice(lastSaid).some((x) => x.undoId)} message={messages[lastSaid].text} busy={busy} onRetry={() => void send(messages[lastSaid].text)} />}
              {m.role === "user" && <DoneSteps messageId={m.id} />}
              <CardOf m={m} designId={openId} onDescribe={() => box.current?.focus()} />
            </Fragment>
          ))}
          <LiveSteps messageId={messages[lastSaid]?.id ?? ""} />
          {isBuilding && !step && <Build name={name} onGuide={onGuide} />}
          {!step && !isBuilding && <AccessCard />}
          {hasParts && !isBuilding && !asking && !step && lastReply >= 0 && <Next />}
        </ul>
      </div>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void go(draft);
        }}
      >
        {picked && hasParts && (
          <span className="mk-picked">
            {PIECE_NAME[picked]}
            <button type="button" aria-label={`Stop pointing at the ${picked}`} onClick={() => setView({ picked: null })}>
              <Icon of="close" size={14} />
            </button>
          </span>
        )}
        <textarea
          ref={box}
          rows={1}
          aria-label="Message Poiara"
          placeholder={picked && hasParts ? `What should change about the ${picked}?` : hasParts ? "Ask Poiara to change anything" : "Describe your robot"}
          value={draft}
          onChange={(e) => setDraft(openId, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void go(draft);
            }
          }}
        />
        <div className="mk-foot">
          {hasParts && (
            <button
              type="button"
              className="mk-point"
              aria-pressed={picking}
              onClick={() => {
                if (!picking) look(false);
                setView({ picking: !picking });
              }}
            >
              <Icon of="point" size={18} />
              Point at a part
            </button>
          )}
          <button type="submit" className="send" aria-label="Send" disabled={busy || !draft.trim()}>
            <Icon of="send" size={20} />
          </button>
        </div>
      </form>
    </div>
  );
}
