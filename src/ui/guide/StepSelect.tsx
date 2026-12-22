"use client";
import type { GuideStep } from "@/guide/steps";

/** The step rail's place on a phone: which step this is, and a way to any other. */
export function StepSelect({ steps, index, done, onGo }: { steps: GuideStep[]; index: number; done: Set<string>; onGo: (i: number) => void }) {
  return (
    <div className="gd-step">
      <select className="gd-select" aria-label="Guide step" value={index} onChange={(e) => onGo(Number(e.target.value))}>
        {steps.map((s, i) => (
          <option key={s.id} value={i}>
            {`Step ${i + 1} of ${steps.length}: ${s.title}${done.has(s.id) ? " ✓ done" : ""}`}
          </option>
        ))}
      </select>
    </div>
  );
}
