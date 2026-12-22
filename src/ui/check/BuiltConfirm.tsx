"use client";

/**
 * The built-bot question, in place of the button that asked. In the chat's words, or, when only the wiring table would
 * change, with what that means for the wires already on the bot (`wires`, one instruction each).
 */
export function BuiltConfirm({ wires = [], onYes, onNo }: { wires?: string[]; onYes: () => void; onNo: () => void }) {
  return (
    <div className="check-confirm" role="group" aria-label="This bot is already built">
      {wires.length > 0 ? (
        <>
          <p>This bot is already built. The new wiring table swaps no parts, but you would have to change these wires on the bot:</p>
          <ul className="check-wires">
            {wires.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <p>Afterwards, compare every wire with the Wiring tab and install again. Go ahead?</p>
        </>
      ) : (
        <p>This bot is already built. Changing this swaps parts you&apos;ve already wired. Go ahead?</p>
      )}
      <button className="msg-btn strong" onClick={onYes}>
        Yes, change it
      </button>
      <button className="msg-btn" autoFocus onClick={onNo}>
        No, leave it
      </button>
    </div>
  );
}
