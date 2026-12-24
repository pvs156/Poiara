"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { addPasskey, PASSKEY_MESSAGES, PasskeyError } from "./passkey";
import { useOpener } from "@/ui/shell/useOpener";
import { useAccount } from "./useAccount";

export const DELETE_CONFIRM = "Delete your account? Designs saved to it are deleted, with your place on the kit list if you joined while signed in, and your bots are unlinked. Designs in this browser stay.";

export function AccountPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useOpener();
  const me = useAccount((s) => s.me);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const n = me?.passkeys ?? 0;
  return (
    <dialog ref={ref} className="sheet" aria-labelledby="account-title" onClose={onClose} onCancel={onClose}>
      <div className="sheet-head">
        <h2 id="account-title">Your account</h2>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <p>{n === 1 ? "1 passkey" : `${n} passkeys`}</p>
      {n === 1 && <p className="sheet-warning">If you lose this device, you&apos;ll lose this account. Add a second passkey.</p>}
      <div className="sheet-actions">
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              try {
                useAccount.getState().setMe(await addPasskey());
              } catch (e) {
                setError(PASSKEY_MESSAGES[e instanceof PasskeyError ? e.kind : "failed"]);
              }
            })
          }
        >
          Add another passkey
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              try {
                await useAccount.getState().signOut();
                onClose();
              } catch {
                setError("Couldn't sign you out. You're still signed in. Try again.");
              }
            })
          }
        >
          Sign out
        </button>
        <button
          className="danger"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (!confirm(DELETE_CONFIRM)) return;
              try {
                await useAccount.getState().deleteAccount();
                onClose();
              } catch {
                setError("Couldn't delete the account. Nothing changed. Try again.");
              }
            })
          }
        >
          Delete my account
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
