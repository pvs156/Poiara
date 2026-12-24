"use client";
/** What Poiara is doing for the message above it, as it happens; then one line that opens. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useProject } from "@/model/store";
import { wiredKey, useModel } from "../state";
import { useWorkStep } from "../workspace/Progress";
import { finishWork, SLOW_MS, useWork, workOf, type WorkStep } from "../workspace/work";
import { Icon } from "./icons";
import { linesOf, type Line } from "./lines";
import { setView, useView } from "./view";

function List({ lines, id }: { lines: Line[]; id?: string }) {
  return (
    <ul className="mk-steps" id={id}>
      {lines.map((l) => (
        <li key={l.id} className={l.now ? "now" : undefined}>
          <i aria-hidden>{!l.now && <Icon of="tick" size={14} />}</i>
          <span aria-current={l.now ? "step" : undefined}>{l.text}</span>
          {l.note && <small>{l.note}</small>}
        </li>
      ))}
    </ul>
  );
}

function Slow({ since, children }: { since: number; children: ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), Math.max(0, since + SLOW_MS - Date.now()));
    return () => clearTimeout(t);
  }, [since]);
  return slow ? <p className="small">{children}</p> : null;
}

/** What draws the body is a big download, once: on a slow connection the first body has to wait for it. */
function First() {
  const [since] = useState(() => Date.now());
  return <Slow since={since}>The first body takes longer: what draws it has to download first, about 7 MB. On a slow connection that can take a minute.</Slow>;
}

/** `messageId`: the last thing the person said. Keeps what was done for it, for this visit. */
export function LiveSteps({ messageId }: { messageId: string }) {
  const step = useWorkStep();
  const openId = useProject((s) => s.openId);
  const project = useProject((s) => s.project);
  const work = useWork((s) => workOf(s, openId));
  const first = useModel((s) => !s.pieces);
  const last = useRef<{ openId: string; messageId: string; step: WorkStep; hadParts: boolean } | null>(null);
  useEffect(() => {
    if (step) {
      last.current = { openId, messageId, step, hadParts: !!work?.hadParts };
      return;
    }
    const was = last.current;
    last.current = null;
    if (!was || was.openId !== openId) return;
    finishWork(openId);
    // An answer that changed nothing has no steps worth keeping.
    if (was.step !== "building" && was.step !== "wiring") return;
    const doc = useProject.getState().project;
    const done = useModel.getState().openedKey === wiredKey(doc);
    const lines = linesOf(done ? "done" : was.step, was.hadParts, doc).filter((l) => !l.now);
    setView({ did: { ...useView.getState().did, [was.messageId]: lines } });
  }, [step, openId, messageId, work]);
  if (!step) return null;
  return (
    <li className={`msg assistant ${work?.phase === "asking" ? "thinking" : "pr-building"}`}>
      <List lines={linesOf(step, !!work?.hadParts, project)} />
      {work?.phase === "asking" && <Slow key={work.since} since={work.since}>Still working on it. A slow answer can take up to half a minute.</Slow>}
      {step === "building" && first && <First />}
    </li>
  );
}

export function DoneSteps({ messageId }: { messageId: string }) {
  const lines = useView((s) => s.did[messageId]);
  const [open, setOpen] = useState(false);
  if (!lines?.length) return null;
  const id = `did-${messageId}`;
  return (
    <li className="msg assistant mk-did">
      <button className="mk-fold" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <Icon of="more" size={12} />
        {lines.length} steps
      </button>
      {open && <List lines={lines} id={id} />}
    </li>
  );
}
