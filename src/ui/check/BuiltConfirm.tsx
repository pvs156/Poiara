"use client";

/** The built-bot question, in the chat's words, in place of the button that asked. */
export function BuiltConfirm({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className="check-confirm" role="group" aria-label="This bot is already built">
      <p>This bot is already built. Changing this swaps parts you&apos;ve already wired. Go ahead?</p>
      <button className="msg-btn strong" onClick={onYes}>
        Yes, change it
      </button>
      <button className="msg-btn" autoFocus onClick={onNo}>
        No, leave it
      </button>
    </div>
  );
}
