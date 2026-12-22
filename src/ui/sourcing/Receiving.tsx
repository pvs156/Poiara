"use client";
import { useState } from "react";
import { partSpec } from "@/catalog/partSpecs";
import type { PartId } from "@/model/ids";
import { outcomeOf, type Answers } from "@/sourcing/status";
import { closeChecks, recordChecks } from "./actions";

/** The checks for a part that has arrived: a yes or no for each, saved together. */
export function Receiving({ partId, name }: { partId: PartId; name: string }) {
  const [answers, setAnswers] = useState<Answers>({});
  const checks = partSpec(partId)?.checks ?? [];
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
              <button type="button" className={answers[c.id] === true ? "chip on" : "chip"} aria-pressed={answers[c.id] === true} onClick={() => setAnswers({ ...answers, [c.id]: true })}>
                Yes
              </button>
              <button type="button" className={answers[c.id] === false ? "chip bad" : "chip"} aria-pressed={answers[c.id] === false} onClick={() => setAnswers({ ...answers, [c.id]: false })}>
                No
              </button>
            </span>
          </li>
        ))}
      </ul>
      <p className="src-hint" role="status">
        {outcome === "mismatch" ? "This will be saved as “Does not match”." : outcome === "verified" ? "All good. This will be saved as “Checked by you”." : `${left} left to answer.`}
      </p>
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
