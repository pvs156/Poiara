"use client";
import { useRef, useState } from "react";

type Status = "idle" | "sending" | "done" | "error";

/** What to say when the server rejects one field. Anything else gets the general retry line. */
const FIELD_MESSAGES: Record<string, string> = {
  email: "Check your email address.",
  kit: "Pick what you'd want.",
  consent: "Tick the box so we can email you.",
  sentence: "Keep the sentence under 200 characters.",
};

function FieldError({ field, at }: { field: string | null; at: string }) {
  if (field !== at) return null;
  return (
    <p className="kit-error" role="alert">
      {FIELD_MESSAGES[at]}
    </p>
  );
}

export function WaitlistForm() {
  const [status, setStatus] = useState<Status>("idle");
  const [badField, setBadField] = useState<string | null>(null);
  const sending = useRef(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setStatus("sending");
    setBadField(null);
    const f = new FormData(e.currentTarget);
    const body = {
      email: String(f.get("email") ?? ""),
      hasPrinter: f.get("hasPrinter") === "on",
      kit: String(f.get("kit") ?? "not-sure"),
      sentence: String(f.get("sentence") ?? "").trim() || undefined,
      price: (f.get("price") as string) || undefined,
      consent: f.get("consent") === "on",
      website: String(f.get("website") ?? "") || undefined,
    };
    try {
      const r = await fetch("/api/waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (r.ok) setStatus("done");
      else {
        const field = r.status === 400 ? String(((await r.json().catch(() => ({}))) as { field?: string }).field ?? "") : "";
        setBadField(field in FIELD_MESSAGES ? field : null);
        setStatus("error");
      }
    } catch {
      setStatus("error");
    } finally {
      sending.current = false;
    }
  }

  if (status === "done") return <p className="kit-done" role="status">You&apos;re on the list. We&apos;ll email you when kits are ready, and nothing else.</p>;

  return (
    <form className="kit-form" onSubmit={submit}>
      <label className="field">
        <span>Email</span>
        <input name="email" type="email" required autoComplete="email" aria-invalid={badField === "email" || undefined} />
      </label>
      <FieldError field={badField} at="email" />
      <label className="check">
        <input name="hasPrinter" type="checkbox" /> I have a 3D printer
      </label>
      <fieldset>
        <legend>What would you want?</legend>
        {[
          ["parts", "Just the parts"],
          ["parts-and-body", "The parts and a printed body"],
          ["assembled", "Ready to use, put together for me"],
          ["not-sure", "Not sure yet"],
        ].map(([v, label], i) => (
          <label key={v} className="check">
            <input type="radio" name="kit" value={v} required defaultChecked={i === 3} /> {label}
          </label>
        ))}
      </fieldset>
      <FieldError field={badField} at="kit" />
      <label className="field">
        <span>What would you make first? (optional)</span>
        <input name="sentence" maxLength={200} placeholder="a lamp that blinks when it's time to stretch" aria-invalid={badField === "sentence" || undefined} />
      </label>
      <FieldError field={badField} at="sentence" />
      <label className="field">
        <span>What would feel fair for a kit? (optional)</span>
        <select name="price" defaultValue="">
          <option value="">Choose…</option>
          <option value="$49">$49</option>
          <option value="$79">$79</option>
          <option value="$129">$129</option>
          <option value="skip">Rather not say</option>
        </select>
      </label>
      <label className="hp" aria-hidden="true">
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <label className="check">
        <input name="consent" type="checkbox" required aria-invalid={badField === "consent" || undefined} /> Email me when kits are ready.
      </label>
      <FieldError field={badField} at="consent" />
      <button className="kit-submit" disabled={status === "sending"}>
        {status === "sending" ? "Saving…" : "Save me a kit"}
      </button>
      {status === "error" && !badField && (
        <p className="kit-error" role="alert">
          That didn&apos;t go through. Try again in a moment.
        </p>
      )}
    </form>
  );
}
