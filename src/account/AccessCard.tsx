"use client";
/** What building asks for, where the site asks for anything: an account with a free place, or one payment. Asked in the chat, where the building steps then go on. */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { setView, startBuilding } from "@/ui/make/view";
import { useOpener } from "@/ui/shell/useOpener";
import { useUi } from "@/ui/state";
import { comeBack, FREE_PLACES, goToPay, loadPlan, needsAccess, stopAsking, takeFreePlace, useAccess, wants, type Note, type Plan } from "./access";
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

export const NOBODY_YET = "Nobody has finished a robot from these designs yet. You build at your own risk.";

function Pay({ plan }: { plan: Extract<Plan, { billing: true }> }) {
  const [busy, setBusy] = useState(false);
  if (!plan.ready) return <p>Payment isn’t set up here yet.</p>;
  return (
    <>
      <div className="mk-replies">
        <button
          className="mk-yes"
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
      <p className="small">{NOBODY_YET}</p>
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
    <>
      <div className="mk-replies">
        <button disabled={busy} onClick={() => go(signInWithPasskey)}>
          Sign in with a passkey
        </button>
        <button disabled={busy} onClick={() => go(createPasskey)}>
          Create a passkey
        </button>
      </div>
      {error && (
        <p className="sheet-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function Ask({ plan, note }: { plan: Extract<Plan, { billing: true }>; note: Note | null }) {
  const { status, me } = useAccount();
  const [passkeys, setPasskeys] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const card = useRef<HTMLLIElement>(null);
  const signedIn = status === "signedIn";
  const free = plan.freeLeft > 0 && plan.google;
  /** Nothing left to ask: Google and a free place. */
  const canGoOn = signedIn && free && me?.email !== undefined;
  const cost = <>Building costs {dollars(plan.price)}, once.</>;
  useEffect(() => {
    // The chat is beside the robot. On a phone it is out of sight on the other pages.
    useUi.getState().setTab("bot");
    setView({ drawer: null, picking: false, picked: null, shelf: false });
    title.current?.focus({ preventScroll: true });
  }, []);
  // All of it, with its button: also when it has more to show.
  useEffect(() => {
    card.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [signedIn, passkeys, note, plan]);
  useEffect(() => {
    if (canGoOn && !note) void goOn();
  }, [canGoOn, note]);
  return (
    <li className="msg assistant mk-build" ref={card}>
      <section aria-labelledby="access-title">
        <h2 id="access-title" ref={title} tabIndex={-1}>
          Let’s build this one
        </h2>
        {note && (
          <p className="access-note" role="status">
            {NOTES[note]}
          </p>
        )}
        {canGoOn ? (
          note ? (
            <div className="mk-replies">
              <button className="mk-yes" onClick={() => void goOn()}>
                Try again
              </button>
            </div>
          ) : (
            <p>One moment…</p>
          )
        ) : signedIn ? (
          <>
            <p>{free ? <>Free with Google for our first {FREE_PLACES} builders, or {dollars(plan.price)}, once.</> : cost}</p>
            {free && <GoogleButton label="Add Google, build for free" />}
            <Pay plan={plan} />
          </>
        ) : (
          <>
            <p>
              Sign in to get your print files, wiring steps and software. {free ? <>Free for our first {FREE_PLACES} builders.</> : cost}
            </p>
            {plan.google && <GoogleButton />}
            {(passkeys || !plan.google) && <Passkeys />}
            <p className="small access-more">
              {plan.google && !passkeys && (
                <>
                  <button className="linkish" onClick={() => setPasskeys(true)}>
                    Use a passkey
                  </button>
                  <span aria-hidden> · </span>
                </>
              )}
              <Link href="/privacy" prefetch={false}>
                Privacy
              </Link>
            </p>
          </>
        )}
      </section>
    </li>
  );
}

/** In the chat, in the place of the building steps, while this site has something to ask first. */
export function AccessCard() {
  const { plan, asking, note } = useAccess();
  return asking && plan?.billing && needsAccess(plan) ? <Ask plan={plan} note={note} /> : null;
}

/** How a sign-in went that somebody started from the menu. */
function NoteDialog({ note, onClose }: { note: Note; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useOpener();
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-labelledby="note-title" onClose={onClose} onCancel={onClose}>
      <div className="sheet-head">
        <h2 id="note-title">Your account</h2>
        <button className="ghost" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <p role="status">{NOTES[note]}</p>
    </dialog>
  );
}

/** Lets somebody in who has access or can have it for free, and goes on with what they pressed. */
async function goOn(): Promise<void> {
  const { plan } = useAccess.getState();
  if (!wants() || !plan?.billing) return;
  const me = useAccount.getState().me;
  if (!plan.access && !(me && me.email !== undefined && plan.freeLeft > 0 && (await takeFreePlace()))) return useAccess.setState({ asking: true });
  stopAsking();
  startBuilding();
}

/** Once, beside the page: knows what this site asks for, and what the signed-in account has. */
export function AccessHost() {
  const { plan, asking, note } = useAccess();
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
  // While the chat asks, it says how it went.
  if (!note || (asking && needsAccess(plan))) return null;
  return <NoteDialog note={note} onClose={stopAsking} />;
}
