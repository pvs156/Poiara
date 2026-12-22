"use client";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import { specFor } from "@/sourcing/need";
import { outcomeOf, type Answers } from "@/sourcing/status";
import { answerCheck, closeChecks, recordChecks } from "./actions";

const NONE: Answers = {};

/** The checks for a part that has arrived: a yes or no for each. The answers are kept as they are given; the result is saved together. */
export function Receiving({ partId, name }: { partId: PartId; name: string }) {
  const project = useProject((s) => s.project);
  const answers = project.sourcing?.answers?.[partId] ?? NONE;
  const checks = specFor(project, partId)?.checks ?? [];
  const outcome = outcomeOf(partId, answers);
  const left = checks.filter((c) => answers[c.id] === undefined).length;
  return (
    <div className="src-receive" role="group" aria-label={`Check what arrived: ${name}`}>
      <p className="src-receive-title">Hold it next to this list. Is each line true?</p>
      <ul>
        {checks.map((c) => (
          <li key={c.id} data-check={c.id}>
            <span id={`src-${partId}-${c.id}`}>{c.text}</span>
            <span className="yn" role="group" aria-labelledby={`src-${partId}-${c.id}`}>
              <button type="button" className={answers[c.id] === true ? "chip on" : "chip"} aria-pressed={answers[c.id] === true} onClick={() => answerCheck(partId, c.id, true)}>
                Yes
              </button>
              <button type="button" className={answers[c.id] === false ? "chip bad" : "chip"} aria-pressed={answers[c.id] === false} onClick={() => answerCheck(partId, c.id, false)}>
                No
              </button>
            </span>
          </li>
        ))}
      </ul>
      <p className="src-hint" role="status">
        {outcome === "mismatch" ? "This will be saved as “Does not match”." : outcome === "verified" ? "All good. This will be saved as “Checked by you”." : `${left} left to answer.`}
      </p>
      <p className="src-hint">Don&apos;t add it to Parts I have as well: it would be counted twice.</p>
      <div className="src-actions">
        <button type="button" className="msg-btn strong" disabled={!outcome} onClick={() => recordChecks(partId, answers)}>
          Save checks
        </button>
        <button type="button" className="msg-btn" onClick={closeChecks}>
          Not now
        </button>
      </div>
    </div>
  );
}
