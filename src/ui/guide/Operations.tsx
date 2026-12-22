"use client";
import type { Operation } from "@/commission/operations";

/**
 * What to do in this step. The full list, or (on a phone) one operation at a time: Back and Next move through them.
 * `one` is null where the full list is the only view.
 */
export function Operations({ operations, one, showAll, onShowAll }: { operations: Operation[]; one: number | null; showAll: boolean; onShowAll: ((all: boolean) => void) | null }) {
  const toggle = onShowAll && operations.length > 1 && (
    <button className="msg-btn" aria-pressed={showAll} onClick={() => onShowAll(!showAll)}>
      {showAll ? "Show one at a time" : "Show all"}
    </button>
  );
  if (one === null)
    return (
      <>
        {toggle && <div className="gd-op-head">{toggle}</div>}
        <ol className="instructions">
          {operations.map((o, i) => (
            <li key={i}>{o.text}</li>
          ))}
        </ol>
      </>
    );
  return (
    <div className="gd-op">
      <div className="gd-op-head">
        <span className="gd-op-count">
          Operation {one + 1} of {operations.length}
        </span>
        {toggle}
      </div>
      <p className="gd-op-text" aria-live="polite">
        {operations[one].text}
      </p>
    </div>
  );
}
