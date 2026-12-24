"use client";
import { useId, useState } from "react";
import { PARTS } from "@/catalog/parts";
import { NOT_SURE, VARIANT_SOURCE, checkLine, variantQuestions, type VariantChoice } from "@/catalog/variants";
import type { OwnedDraft } from "@/inventory/model";
import type { PartId } from "@/model/ids";

/** What new designs use, and the one the form was opened for. */
const choicesFor = (opened?: PartId) => PARTS.filter((p) => p.approved || p.id === opened);
const MAX_QTY = 9999;

/** Focus now, and again when the dialog around it opens (showModal looks for the attribute, which React does not write). */
export const takeFocus = (el: HTMLElement | null) => {
  el?.setAttribute("autofocus", "");
  el?.focus();
};

const unsure = (partId: PartId) => Object.fromEntries(variantQuestions(partId).map((q) => [q.id, NOT_SURE]));

/** What a chosen answer means, in words. */
function Verdict({ choice }: { choice: VariantChoice }) {
  if (choice.fit === "fits") return <span className="inv-have">Fits.</span>;
  if (choice.fit === "does-not-fit") return <span className="inv-no-fit">Does not fit. {choice.why}</span>;
  return <span className="inv-maybe">{choice.why ? `Might not fit. ${choice.why}` : "While you are not sure, this part does not count as one you have."}</span>;
}

/** Adds or edits one owned part. Nothing is saved before Save. */
export function OwnedPartForm({ title, initial, onSave, onCancel }: { title: string; initial: Partial<OwnedDraft>; onSave: (d: OwnedDraft) => void; onCancel: () => void }) {
  const id = useId();
  const [partId, setPartId] = useState<PartId>(initial.partId ?? choicesFor()[0].id);
  const [variant, setVariant] = useState<Record<string, string>>({ ...unsure(partId), ...initial.variant });
  const [qty, setQty] = useState(String(initial.qty ?? 1));
  const [checked, setChecked] = useState(initial.checked ?? false);
  const [note, setNote] = useState(initial.note ?? "");
  const [refused, setRefused] = useState(false);
  const questions = variantQuestions(partId);
  const count = /^\d+$/.test(qty.trim()) ? Number(qty) : NaN;
  const qtyOk = count >= 1 && count <= MAX_QTY;

  const pickPart = (next: PartId) => {
    // Another part: the answers and the tick were about the old one.
    setPartId(next);
    setVariant(unsure(next));
    setChecked(false);
  };

  return (
    <form
      className="inv-form"
      noValidate
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!qtyOk) return setRefused(true);
        onSave({ partId, variant, qty: count, checked, note });
      }}
    >
      <h4 id={`${id}-title`}>{title}</h4>
      <div className="inv-field">
        <label htmlFor={`${id}-part`}>Part</label>
        <select id={`${id}-part`} ref={takeFocus} value={partId} onChange={(e) => pickPart(e.target.value as PartId)}>
          {choicesFor(initial.partId).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      {questions.map((q) => {
        // A saved answer this version does not know reads as "Not sure".
        const choice = q.choices.find((c) => c.id === variant[q.id]) ?? q.choices.find((c) => c.id === NOT_SURE)!;
        return (
          <div className="inv-field" key={`${partId}-${q.id}`}>
            <label htmlFor={`${id}-${q.id}`}>{q.label}</label>
            <select id={`${id}-${q.id}`} aria-describedby={`${id}-${q.id}-how ${id}-${q.id}-fit`} value={choice.id} onChange={(e) => setVariant({ ...variant, [q.id]: e.target.value })}>
              {q.choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <p className="inv-hint" id={`${id}-${q.id}-how`}>
              {q.how}
            </p>
            <p className="inv-hint" id={`${id}-${q.id}-fit`} aria-live="polite">
              <Verdict choice={choice} />
            </p>
          </div>
        );
      })}
      {questions.length > 0 && <p className="note">{VARIANT_SOURCE}</p>}
      <div className="inv-field">
        <label htmlFor={`${id}-qty`}>How many</label>
        <input
          id={`${id}-qty`}
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_QTY}
          step={1}
          value={qty}
          aria-invalid={refused && !qtyOk}
          aria-describedby={refused && !qtyOk ? `${id}-qty-error` : undefined}
          onChange={(e) => {
            setQty(e.target.value);
            setRefused(false);
          }}
        />
        {refused && !qtyOk && (
          <p className="issue" role="alert" id={`${id}-qty-error`}>
            {`Enter a whole number from 1 to ${MAX_QTY}.`}
          </p>
        )}
      </div>
      <div className="inv-field">
        <label htmlFor={`${id}-note`}>Note (optional)</label>
        <input id={`${id}-note`} type="text" maxLength={200} value={note} placeholder="Where it is, or what its label says" onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="inv-tick">
        <input id={`${id}-checked`} type="checkbox" checked={checked} aria-describedby={`${id}-check-line`} onChange={(e) => setChecked(e.target.checked)} />
        <label htmlFor={`${id}-checked`}>I checked this against the part in my hand</label>
        <p className="inv-hint" id={`${id}-check-line`}>
          {checkLine(partId)}
        </p>
      </div>
      <div className="sheet-actions">
        <button type="submit" className="primary">
          Save
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
