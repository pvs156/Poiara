"use client";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { FEATURES } from "@/catalog/features";
import { saveRequirements, type RequirementsResult } from "@/chat/send";
import { TIMER_NOT_YET } from "@/intake/clarify";
import type { IntakeDraft, Mark } from "@/intake/draft";
import type { AnswerKey, Answers } from "@/intake/extract";
import { allowanceText } from "@/cost/allowance";
import { addable, allowanceFor, allWants, answersOf, answerText, choicesOf, conflictsFor, neededBy, pickChoice, planSave, QUESTIONS, reopenedDraft, savedDraft, wantsOf, type Question, type Wants } from "@/intake/summary";
import type { FeatureId } from "@/model/ids";
import { useProject } from "@/model/store";
import { useInventory } from "@/stores/inventory";
import { slotFilled } from "../ext";
import { openWorkshop } from "../ext/Workshop";

type SetDraft = (next: IntakeDraft) => void;

/** A press can remove the button that was pressed (an answered question closes). Keep the keyboard focus nearby. */
export function useKeepFocus(ref: RefObject<HTMLElement | null>) {
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
    pressed.current = false;
  });
  return () => {
    pressed.current = true;
  };
}

function Choices({ draft, onChange, onDescribe }: { draft: IntakeDraft; onChange: SetDraft; onDescribe?: () => void }) {
  const choices = choicesOf(draft);
  if (!choices.length) return null;
  return (
    <>
      <div className="intake-choices" role="group" aria-label="Pick one">
        {choices.map((c) => (
          <button key={c.id} className="intake-choice" aria-pressed={draft.choice === c.id} onClick={() => onChange(pickChoice(draft, c.id))}>
            <strong>{c.label}</strong>
            <small>{c.detail}</small>
          </button>
        ))}
      </div>
      {draft.why === "ambiguous" && <p className="note intake-line">{TIMER_NOT_YET}</p>}
      {onDescribe && (
        <button className="msg-btn" onClick={onDescribe}>
          Describe it differently
        </button>
      )}
    </>
  );
}

const MARKS: { mark: Mark; label: string }[] = [
  { mark: "must", label: "Must have" },
  { mark: "nice", label: "Nice to have" },
  { mark: "out", label: "Leave out" },
];

function WantRow({ id, wants, onMark }: { id: FeatureId; wants: Wants; onMark: (id: FeatureId, mark: Mark) => void }) {
  const name = FEATURES[id].name;
  const needs = neededBy(id, wants);
  const now: Mark = wants.must.includes(id) ? "must" : "nice";
  return (
    <li className="intake-want">
      <span className="intake-name">{name}</span>
      {needs.length > 0 ? (
        <small className="intake-dep">
          {now === "must" ? "Must have" : "Nice to have"}. Needed by {needs.map((n) => FEATURES[n].name).join(", ")}
        </small>
      ) : (
        <span className="chips" role="group" aria-label={name}>
          {MARKS.map(({ mark, label }) => (
            <button key={mark} className={now === mark ? "chip on" : "chip"} aria-pressed={now === mark} onClick={() => onMark(id, mark)}>
              {label}
            </button>
          ))}
        </span>
      )}
    </li>
  );
}

function QuestionRow({ q, value, onAnswer }: { q: Question; value: Answers[AnswerKey]; onAnswer: (key: AnswerKey, value: Answers[AnswerKey]) => void }) {
  const [editing, setEditing] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  const open = editing || value === undefined;
  // The chips go away once answered: the focus moves to this row's Change button.
  useEffect(() => {
    if (!open && closed.current) changeButton.current?.focus({ preventScroll: true });
    closed.current = false;
  }, [open]);
  const finish = (v: Answers[AnswerKey]) => {
    closed.current = true;
    setEditing(false);
    onAnswer(q.key, v);
  };
  if (!open)
    return (
      <li className="intake-answer">
        <span className="intake-short">{q.short}</span>
        <span className="intake-value">{answerText(q.key, value)}</span>
        <button ref={changeButton} className="msg-btn" aria-label={`Change ${q.short}`} onClick={() => setEditing(true)}>
          Change
        </button>
        {q.key === "ownsParts" && value === "yes" && slotFilled("workshop.section") && (
          <button className="msg-btn intake-wide" onClick={() => openWorkshop("intake:owned")}>
            List them in My Workshop
          </button>
        )}
      </li>
    );
  const many = q.many && Array.isArray(value) ? value : [];
  const isOn = (v: string | number) => (q.many ? many.includes(String(v)) : value === v);
  const press = (v: string | number) => {
    if (!q.many) return finish(v as Answers[AnswerKey]);
    setEditing(true); // several answers: the row stays open until Done
    onAnswer(q.key, many.includes(String(v)) ? many.filter((x) => x !== v) : [...many, String(v)]);
  };
  return (
    <li className="intake-question">
      <span className="intake-ask">{q.ask}</span>
      <span className="chips" role="group" aria-label={q.ask}>
        {q.options.map((o) => (
          <button key={o.value} className={isOn(o.value) ? "chip on" : "chip"} aria-pressed={isOn(o.value)} onClick={() => press(o.value)}>
            {o.label}
          </button>
        ))}
        {q.many && (
          <button className="chip" onClick={() => finish([])}>
            None yet
          </button>
        )}
        {q.many && many.length > 0 && (
          <button className="msg-btn strong" onClick={() => finish(many)}>
            Done
          </button>
        )}
        <button className="chip muted" onClick={() => finish("unknown")}>
          Skip / not sure
        </button>
      </span>
    </li>
  );
}

/**
 * The requirements card: the choices (when the first message needs one), then an editable summary of what the bot
 * should do, the questions still open, what doesn't fit together, and what is left out. The caller keeps the draft.
 */
export function IntakeCard({ draft, onChange, onSaved, onClose, closeLabel, onDescribe }: { draft: IntakeDraft; onChange: SetDraft; onSaved: (r: RequirementsResult) => void; onClose?: () => void; closeLabel?: string; onDescribe?: () => void }) {
  const doc = useProject((s) => s.project);
  const inventory = useInventory((s) => s.data.items);
  const [reasons, setReasons] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const onPress = useKeepFocus(ref);
  const wants = wantsOf(doc, draft);
  const features = allWants(wants);
  const more = addable(doc, draft);
  const answers = answersOf(doc, draft);
  const conflicts = useMemo(() => conflictsFor(doc, draft, { inventory }), [doc, draft, inventory]);
  const allowance = useMemo(() => allowanceFor(doc, draft, { inventory }), [doc, draft, inventory]);
  const plan = useMemo(() => planSave(doc, draft), [doc, draft]);
  const left = draft.unsupported ?? doc.unsupported;
  const hasParts = doc.parts.length > 0;
  const chosen = draft.why === "fit" || Boolean(draft.choice);

  const change: SetDraft = (next) => {
    setReasons([]);
    onChange(next);
  };
  const mark = (id: FeatureId, m: Mark) => change({ ...draft, marks: { ...draft.marks, [id]: m } });
  const answer = (key: AnswerKey, value: Answers[AnswerKey]) => change({ ...draft, answers: { ...draft.answers, [key]: value } });
  const save = () => {
    const r = saveRequirements(draft);
    if (r.status === "refused") setReasons(r.reasons);
    else onSaved(r);
  };

  return (
    <div className="intake-card" ref={ref} tabIndex={-1} role="group" aria-label="Requirements" onClickCapture={onPress}>
      <Choices draft={draft} onChange={change} onDescribe={onDescribe} />
      {chosen && (
        <>
          <h3 className="intake-h">What it should do</h3>
          {features.length > 0 ? (
            <ul className="intake-wants">
              {features.map((id) => (
                <WantRow key={id} id={id} wants={wants} onMark={mark} />
              ))}
            </ul>
          ) : (
            <p className="note intake-line">Add at least one thing it should do.</p>
          )}
          {more.length > 0 && (
            <div className="intake-more">
              <span className="intake-ask">Add something</span>
              <span className="chips" role="group" aria-label="Add something">
                {more.map((id) => (
                  <button key={id} className="chip" onClick={() => mark(id, "nice")}>
                    <span aria-hidden>+ </span>
                    {FEATURES[id].name}
                  </button>
                ))}
              </span>
            </div>
          )}

          <h3 className="intake-h">About you and your desk</h3>
          <p className="note intake-line">All optional. Skip any you like.</p>
          <ul className="intake-questions">
            {QUESTIONS.map((q) => (
              <QuestionRow key={q.key} q={q} value={answers[q.key]} onAnswer={answer} />
            ))}
          </ul>

          <div aria-live="polite">
            {conflicts.length > 0 && (
              <div className="intake-conflicts">
                <h3 className="intake-h">Worth knowing</h3>
                <ul>
                  {conflicts.map((c) => (
                    <li key={c.id}>{c.text}</li>
                  ))}
                </ul>
              </div>
            )}
            {allowance && allowance.kind !== "over" && <p className="note intake-line">{allowanceText(allowance)}</p>}
          </div>
          {left.length > 0 && (
            <div className="intake-out">
              <h3 className="intake-h">Unsupported — will be left out</h3>
              <ul>
                {left.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </div>
          )}

          {reasons.length > 0 && (
            <p className="issue" role="alert">
              That can&apos;t be built, so nothing was changed. {reasons.join(" ")}
            </p>
          )}
          <div className="intake-actions">
            <button className="primary" disabled={!features.length} onClick={save}>
              {!hasParts ? "Choose parts" : plan.kind === "save" && plan.edits.length ? "Update my bot" : "Save"}
            </button>
            {onClose && (
              <button className="secondary" onClick={onClose}>
                {closeLabel}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** The card's place in the chat: a line that offers it, the card itself, or what became of it. */
export function ChatIntake({ draft, onChange, onDescribe }: { draft: IntakeDraft; onChange: SetDraft; onDescribe: () => void }) {
  const hasParts = useProject((s) => s.project.parts.length > 0);
  const answered = useProject((s) => Object.keys(s.project.intake ?? {}).length > 0);
  const ref = useRef<HTMLLIElement>(null);
  const onPress = useKeepFocus(ref);
  const opened = useRef(false);
  useEffect(() => {
    if (draft.stage === "open" && opened.current) ref.current?.scrollIntoView?.({ block: "start" });
    opened.current = false;
  }, [draft.stage]);
  const open = (next: IntakeDraft) => {
    opened.current = true;
    onChange({ ...next, stage: "open" });
  };

  if (draft.stage === "offer" && !hasParts) return null;
  return (
    // The chat log reads out what is added to it; the card says for itself what is worth reading.
    <li className="intake-item" ref={ref} tabIndex={-1} onClickCapture={onPress} aria-live="off">
      {draft.stage === "offer" && (
        <button className="msg-btn" onClick={() => open(draft)}>
          Check this build fits you
        </button>
      )}
      {draft.stage === "open" && (
        <IntakeCard draft={draft} onChange={onChange} onSaved={() => onChange(savedDraft(draft, useProject.getState().project))} onDescribe={onDescribe} {...(draft.why === "fit" ? { onClose: () => onChange({ ...draft, stage: "offer" }), closeLabel: "Not now" } : {})} />
      )}
      {draft.stage === "done" && (
        <p className="intake-done">
          {answered ? "Your answers are saved with this design." : "Nothing to change."}{" "}
          <button className="msg-btn" onClick={() => open(reopenedDraft(draft, useProject.getState().project))}>
            Change them
          </button>
        </p>
      )}
      {draft.stage === "replaced" && <p className="intake-done">You described it again below.</p>}
    </li>
  );
}
