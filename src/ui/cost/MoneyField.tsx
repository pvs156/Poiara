"use client";
import { useId, useState, type Ref } from "react";
import { parseUsd } from "@/cost/edit";

type Props = {
  /** Shown above the box. */
  label: string;
  /** The full name for a screen reader, when the visible label is not enough on its own. */
  name?: string;
  value: number | undefined;
  /** Every valid keystroke is saved; an emptied box is `undefined`. */
  onChange: (usd: number | undefined) => void;
  placeholder?: string;
  hint?: string;
  inputRef?: Ref<HTMLInputElement>;
};

/** One amount in US dollars. What is typed stays as typed until the box is left; a value that is not a price is not saved. */
export function MoneyField({ label, name, value, onChange, placeholder, hint, inputRef }: Props) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const read = draft === null ? null : parseUsd(draft);
  const bad = read !== null && !read.ok;
  // A saved value that is no longer what was typed (a reset, another store's price) wins over the text.
  const text = draft !== null && read && (!read.ok || read.usd === value) ? draft : (value?.toFixed(2) ?? "");
  const about = bad ? `${id}-bad` : hint ? `${id}-hint` : undefined;
  return (
    <div className="cost-field">
      <label htmlFor={id} aria-label={name}>
        {label}
      </label>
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
            setDraft(e.target.value);
            const next = parseUsd(e.target.value);
            if (next.ok) onChange(next.usd);
          }}
          onBlur={() => !bad && setDraft(null)}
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
