"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAccess } from "./access";
import { AccountPanel } from "./AccountPanel";
import { GoogleButton } from "./GoogleButton";
import { createPasskey, PASSKEY_MESSAGES, PasskeyError, signInWithPasskey } from "./passkey";
import { useOpener } from "@/ui/shell/useOpener";
import { useAccount } from "./useAccount";

export function SignInDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useOpener();
  const google = useAccess((s) => s.plan?.google === true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const go = async (ceremony: typeof createPasskey) => {
    setBusy(true);
    setError(null);
    try {
      const me = await ceremony();
      onClose();
      await useAccount.getState().signedIn(me);
    } catch (e) {
      setError(PASSKEY_MESSAGES[e instanceof PasskeyError ? e.kind : "failed"]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog ref={ref} className="sheet" aria-labelledby="signin-title" onClose={onClose} onCancel={onClose}>
      <div className="sheet-head">
        <h2 id="signin-title">Sign in to Poiara</h2>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <p className="lede">Your designs follow you to your other computers.{google ? " No password." : " No email, no password."}</p>
      {google && (
        <div className="sheet-actions">
          <GoogleButton />
        </div>
      )}
      <div className="sheet-actions">
        <button className={google ? "secondary" : "primary"} disabled={busy} onClick={() => go(signInWithPasskey)}>
          Sign in with a passkey
        </button>
        <button className="secondary" disabled={busy} onClick={() => go(createPasskey)}>
          Create a passkey
        </button>
      </div>
      {error && (
        <p className="sheet-error" role="alert">
          {error}
        </p>
      )}
      <p className="small sheet-privacy">
        <Link href="/privacy" prefetch={false}>Privacy and terms</Link>
      </p>
    </dialog>
  );
}

/** "Sign in" when signed out, "Account" when signed in. */
export function AccountButton() {
  const status = useAccount((s) => s.status);
  const [open, setOpen] = useState(false);
  const signedIn = status === "signedIn";
  return (
    <>
      <button className="ghost" disabled={status === "checking"} onClick={() => setOpen(true)}>
        {signedIn ? "Account" : "Sign in"}
      </button>
      {open && !signedIn && <SignInDialog onClose={() => setOpen(false)} />}
      {open && signedIn && <AccountPanel onClose={() => setOpen(false)} />}
    </>
  );
}

const SYNC_TEXT = { saving: "Saving…", saved: "Saved to your account", offline: "Couldn't reach your account. Saved in this browser.", full: "Your account is full. Saved in this browser only. Delete a project to make room." } as const;

/** Signed in only: whether the open work has reached the account. */
export function SyncStatus() {
  const status = useAccount((s) => s.status);
  const sync = useAccount((s) => s.sync);
  if (status !== "signedIn" || sync === "idle") return null;
  return (
    <span className={`sync-status ${sync}`} data-testid="sync-status" aria-live="polite">
      {SYNC_TEXT[sync]}
    </span>
  );
}
