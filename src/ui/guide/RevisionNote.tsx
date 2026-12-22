"use client";
import type { ChangedStep } from "@/commission/resume";

const WHY: Record<ChangedStep["reason"], string> = { new: "new", changed: "changed", recheck: "has checks to repeat" };

/** Shown when the design changed since the builder left the guide, until they say they have read it. */
export function RevisionNote({ steps, onGo, onAccept }: { steps: ChangedStep[]; onGo: (id: string) => void; onAccept: () => void }) {
  return (
    <div className="gd-revision" role="status">
      {steps.length ? (
        <>
          <p>The design changed since you left. These steps need rechecking:</p>
          <ul>
            {steps.map((s) => (
              <li key={s.id}>
                <button className="linkish" onClick={() => onGo(s.id)}>
                  {s.title}
                </button>{" "}
                <small>({WHY[s.reason]})</small>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>The design changed since you left. None of the steps you finished needs rechecking.</p>
      )}
      <button className="msg-btn" onClick={onAccept}>
        Got it
      </button>
    </div>
  );
}
