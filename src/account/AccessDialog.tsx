"use client";
/** What building asks for, where the site asks for anything: an account with a free place, or one payment. */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { startBuilding } from "@/ui/make/view";
import { useOpener } from "@/ui/shell/useOpener";
import { comeBack, FREE_PLACES, goToPay, loadPlan, takeFreePlace, useAccess, wants, type Note, type Plan } from "./access";
import { GoogleButton } from "./GoogleButton";
import { createPasskey, PASSKEY_MESSAGES, PasskeyError, signInWithPasskey } from "./passkey";
import { useAccount } from "./useAccount";

const NOTES: Record<Note, string> = {
  cancelled: "You didn’t finish signing in with Google. Nothing changed.",
  failed: "Signing in with Google didn’t work. Nothing changed. Try again.",
  taken: "That Google account already belongs to another Poiara account. Sign out, then continue with Google to use that one.",
  limit: "Too many new accounts were started from your network today. Try again tomorrow. Signing in still works.",
  unpaid: "You left the payment page. No payment was made.",
  "not-paid": "The payment hasn’t reached Poiara. If you did pay, wait a minute and open this page again.",
  unreachable: "Poiara couldn’t be reached. Nothing changed. Try again.",
  gone: "The last free place has just gone.",
};

const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

function Pay({ plan }: { plan: Extract<Plan, { billing: true }> }) {
  const [busy, setBusy] = useState(false);
  if (!plan.ready) return <p>Payment isn’t set up here yet.</p>;
  return (
    <>
      <div className="sheet-actions">
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await goToPay();
            setBusy(false);
          }}
        >
          Pay {dollars(plan.price)} (test)
        </button>
      </div>
      <p className="small">This is a test. No real money is taken, and real cards don’t work. On Stripe’s page, use the card 4242 4242 4242 4242 with any future date and any code.</p>
    </>
  );
}

function Passkeys() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (ceremony: typeof createPasskey) => {
    setBusy(true);
    setError(null);
    try {
      void useAccount.getState().signedIn(await ceremony());
    } catch (e) {
      setError(PASSKEY_MESSAGES[e instanceof PasskeyError ? e.kind : "failed"]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="access-passkeys">
      <summary>Use a passkey instead</summary>
      <div className="sheet-actions">
        <button className="secondary" disabled={busy} onClick={() => go(signInWithPasskey)}>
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
    </details>
  );
}

function AccessDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useOpener();
  const { plan, asking, note } = useAccess();
  const { status, me } = useAccount();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  const ask = asking && plan?.billing && !plan.access ? plan : null;
  const signedIn = status === "signedIn";
  const hasGoogle = me?.email !== undefined;
  const left = ask?.freeLeft ?? 0;
  return (
    <dialog ref={ref} className="sheet" aria-labelledby="access-title" onClose={onClose} onCancel={onClose}>
      <div className="sheet-head">
        <h2 id="access-title">{ask ? "Build your robot" : "Your account"}</h2>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      {note && (
        <p className="access-note" role="status">
          {NOTES[note]}
        </p>
      )}
      {ask && (
        <>
          <p className="lede">Designing is free. Building opens the print files, the step-by-step guide and the software install, for every robot you design.</p>
          {left > 0 ? (
            <p>
              <b>
                {left} of the {FREE_PLACES} free places {left === 1 ? "is" : "are"} left.
              </b>{" "}
              {ask.google ? "They are for people who sign in with Google, one each." : "They need Google sign-in, which isn’t set up here yet."}
            </p>
          ) : (
            <p>
              The free places are gone. Building costs <b>{dollars(ask.price)}, once</b>.{!signedIn && " Sign in first, so that Poiara knows it was you."}
            </p>
          )}
          {!signedIn ? (
            <>
              {ask.google && (
                <div className="sheet-actions">
                  <GoogleButton />
                </div>
              )}
              <Passkeys />
            </>
          ) : (
            <>
              {left > 0 && ask.google && !hasGoogle && (
                <div className="sheet-actions">
                  <GoogleButton label="Add Google for a free place" />
                </div>
              )}
              {left > 0 && hasGoogle ? (
                <div className="sheet-actions">
                  <button className="primary" onClick={() => void goOn()}>
                    Take a free place
                  </button>
                </div>
              ) : (
                <Pay plan={ask} />
              )}
            </>
          )}
          <p className="small">Nobody has finished a robot from these designs yet. You build at your own risk.</p>
        </>
      )}
      <p className="small sheet-privacy">
        <Link href="/privacy" prefetch={false}>Privacy and terms</Link>
      </p>
    </dialog>
  );
}

/** Lets somebody in who has access or can have it for free, and goes on with what they pressed. */
async function goOn(): Promise<void> {
  const { plan } = useAccess.getState();
  if (!wants() || !plan?.billing) return;
  const me = useAccount.getState().me;
  if (!plan.access && !(me && me.email !== undefined && plan.freeLeft > 0 && (await takeFreePlace()))) return useAccess.setState({ asking: true });
  wants(false);
  useAccess.setState({ asking: false, note: null });
  startBuilding();
}

/** Once, beside the page: knows what this site asks for, and what the signed-in account has. */
export function AccessHost() {
  const { asking, note } = useAccess();
  const status = useAccount((s) => s.status);
  const id = useAccount((s) => s.me?.id);
  useEffect(() => {
    if (status === "checking") return;
    let live = true;
    void (async () => {
      await loadPlan();
      if (!live) return;
      await comeBack();
      if (live && id && wants()) await goOn();
    })();
    return () => {
      live = false;
    };
  }, [status, id]);
  if (!asking && !note) return null;
  return (
    <AccessDialog
      onClose={() => {
        wants(false);
        useAccess.setState({ asking: false, note: null });
      }}
    />
  );
}
