"use client";
import { useState } from "react";
import { BUDGET_ERROR, parseBudget, withAnswers, type Answers } from "@/check/answers";
import { budgetNote } from "@/check/budget";
import { useProject } from "@/model/store";
import { BudgetLine } from "../cost/BudgetLine";
import { useEstimate } from "../cost/useEstimate";

export const BUDGET_FIELD = "check-budget";
export const SOLDER_FIELD = "check-solder";
export const WIFI_FIELD = "check-wifi";

const SOLDER = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unknown", label: "Not sure" },
] as const;
const WIFI = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "restricted", label: "Office or school network" },
  { value: "unknown", label: "Not sure" },
] as const;

const answer = (change: Answers) => {
  const { project, set } = useProject.getState();
  set({ intake: withAnswers(project.intake, change) });
};

function Choice<T extends string>({ id, question, options, value, onPick }: { id: string; question: string; options: readonly { value: T; label: string }[]; value: T | undefined; onPick: (v: T) => void }) {
  return (
    <div className="check-question">
      <span aria-hidden>{question}</span>
      <div className="chips" role="group" id={id} aria-label={question}>
        {options.map((o) => (
          <button key={o.value} type="button" className={value === o.value ? "chip on" : "chip"} aria-pressed={value === o.value} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The three answers the report needs. They are the requirements card's own answers (`doc.intake`), so each is asked once. */
export function ConstraintsCard() {
  const project = useProject((s) => s.project);
  // The same estimate as the budget row and the Parts tab, model included.
  const { estimate } = useEstimate();
  const { intake } = project;
  const saved = typeof intake?.budgetUsd === "number" ? String(intake.budgetUsd) : "";
  // What is being typed, so "4." or a refused amount stays in the box; null shows what is saved.
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const typed = (text: string, unreadable: boolean) => {
    setDraft(text);
    const budget = parseBudget(text);
    if (unreadable || !budget.ok) return setBad(true);
    setBad(false);
    answer({ budgetUsd: budget.usd });
  };
  return (
    <div className="check-answers" role="region" aria-labelledby="check-answers-title">
      <h2 id="check-answers-title">About your build</h2>
      <p className="note">Answer what you can. An empty answer stays unknown in the report.</p>
      <div className="check-question">
        <label htmlFor={BUDGET_FIELD}>Budget in US dollars</label>
        <div>
          <span className="check-money">
            <span aria-hidden>$</span>
            <input
              id={BUDGET_FIELD}
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              placeholder="No budget"
              value={draft ?? saved}
              aria-invalid={bad}
              aria-describedby={bad ? "check-budget-error check-budget-note" : "check-budget-note"}
              onChange={(e) => typed(e.target.value, Boolean(e.target.validity?.badInput))}
              onBlur={() => {
                if (!bad) setDraft(null);
              }}
            />
          </span>
          {bad && (
            <p id="check-budget-error" role="alert" className="issue">
              {BUDGET_ERROR}
            </p>
          )}
          <small id="check-budget-note">{budgetNote(estimate.unknown)}</small>
          <BudgetLine doc={project} estimate={estimate} />
        </div>
      </div>
      <Choice id={SOLDER_FIELD} question="Can you solder?" options={SOLDER} value={intake?.canSolder} onPick={(canSolder) => answer({ canSolder })} />
      <Choice id={WIFI_FIELD} question="Is there Wi-Fi where the bot will sit?" options={WIFI} value={intake?.wifi} onPick={(wifi) => answer({ wifi })} />
    </div>
  );
}
