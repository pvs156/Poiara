"use client";
/** Under the offline note: what the simple rules made of the message, so nothing is lost without a word. */
import { useMemo } from "react";
import { useProject } from "@/model/store";
import { canRetry, understoodOf } from "./understood";

function Part({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <>
      <dt>{title}</dt>
      {lines.map((l) => (
        <dd key={l}>{l}</dd>
      ))}
    </>
  );
}

export function Degraded({ message, changed, busy, onRetry }: { message: string; /** Whether this message changed the design. If not, what the design has is not what was understood of it. */ changed: boolean; busy: boolean; onRetry: () => void }) {
  const doc = useProject((s) => s.project);
  const { understood, open, conflicts } = useMemo(() => understoodOf(doc), [doc]);
  const retry = useMemo(() => canRetry(message, doc), [message, doc]);
  return (
    <li className="msg system pr-understood" aria-label="What I understood">
      <p>Poiara&apos;s AI didn&apos;t answer, so simple rules read your message. {changed ? "Check that nothing is missing." : "It changed nothing on your robot."}</p>
      {changed && (
        <dl>
          <Part title="Understood" lines={understood} />
          <Part title="Still open" lines={open} />
          <Part title="Conflict" lines={conflicts} />
        </dl>
      )}
      {changed && !understood.length && !open.length && !conflicts.length && <p>Nothing in it was understood yet.</p>}
      {retry ? (
        <button className="msg-btn" disabled={busy} onClick={onRetry}>
          Retry
        </button>
      ) : (
        <p className="small">Something missing? Say just that part.</p>
      )}
    </li>
  );
}
