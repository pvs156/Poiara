"use client";
import { useId, useState, type Ref } from "react";
import { parseUsd } from "@/cost/edit";

type Props = {
  /** Shown above the box. */
  label: string;
  /** The full name, for a screen reader, when the visible label is not enough on its own. */
  name?: string;
  value: number | undefined;
  /** Called with every valid amount as it is typed, and with the amount from before the typing once the text stops being one. Empty is `undefined`. */
  onChange: (usd: number | undefined) => void;
  placeholder?: string;
  hint?: string;
  inputRef?: Ref<HTMLInputElement>;
};

/** What is being typed; `before` is the amount saved when the typing began, and `saved` the one saved for this text. */
type Draft = { text: string; before: number | undefined; saved: number | undefined; left: boolean };

/** One amount in US dollars. What is typed stays as typed until the box is left. Text that is not a price saves nothing, not even the digits before the mistake. */
export function MoneyField({ label, name, value, onChange, placeholder, hint, inputRef }: Props) {
  const id = useId();
  const [typed, setTyped] = useState<Draft | null>(null);
  // An amount changed from outside (a reset, another store's price) wins over the text.
  const draft = typed && typed.saved === value ? typed : null;
  // "1," may still become 1,299: only a character no price has is refused before the box is left.
  const bad = draft !== null && !parseUsd(draft.text).ok && (draft.left || /[^\d.,\s]/.test(draft.text));
  const text = draft?.text ?? value?.toFixed(2) ?? "";
  const about = bad ? `${id}-bad` : hint ? `${id}-hint` : undefined;
  return (
    <div className="cost-field">
      <label htmlFor={id}>{label}</label>
      <span className="cost-money">
        <span aria-hidden>$</span>
        <input
          id={id}
          ref={inputRef}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={name}
          aria-invalid={bad}
          aria-describedby={about}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            const before = draft ? draft.before : value;
            const next = parseUsd(e.target.value);
            const saved = next.ok ? next.usd : before;
            setTyped({ text: e.target.value, before, saved, left: false });
            if (saved !== value) onChange(saved);
          }}
          onBlur={() => setTyped(draft && !parseUsd(draft.text).ok ? { ...draft, left: true } : null)}
        />
      </span>
      {bad ? (
        <p className="issue" role="alert" id={`${id}-bad`}>
          Type a price in US dollars, like 4.99. It was not saved.
        </p>
      ) : (
        hint && (
          <p className="cost-hint" id={`${id}-hint`}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}
