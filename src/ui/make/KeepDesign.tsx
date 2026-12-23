"use client";
/** Parts take days to arrive, and a browser may clear what it holds meanwhile: one line on how to keep the design. */
import { useEffect, useState } from "react";
import { SignInDialog } from "@/account/AccountButton";
import { useAccount } from "@/account/useAccount";
import { saveProjectFile } from "../guide/Handoff";

export function KeepDesign() {
  const signedOut = useAccount((s) => s.status === "signedOut");
  const [signingIn, setSigningIn] = useState(false);
  const [saved, setSaved] = useState(false);
  // Asks the browser not to clear this site by itself. It may refuse, or not know the question.
  useEffect(() => void navigator.storage?.persist?.().catch(() => {}), []);
  if (!signedOut) return null;
  return (
    <div className="mk-keep">
      Keep this design: it is only in this browser.{" "}
      <button className="linkish" onClick={() => setSigningIn(true)}>
        Sign in
      </button>{" "}
      or{" "}
      <button
        className="linkish"
        onClick={() => {
          saveProjectFile();
          setSaved(true);
        }}
      >
        save the file
      </button>
      . <span role="status">{saved && "To open the file later, press Start from a ready design, then Open project file."}</span>
      {signingIn && <SignInDialog onClose={() => setSigningIn(false)} />}
    </div>
  );
}
