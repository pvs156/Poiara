"use client";
import { useState } from "react";
import { AccountButton } from "@/account/AccountButton";
import { useAccount } from "@/account/useAccount";
import { canFlash } from "@/flash/flasher";
import { exportProjectJson, useProject } from "@/model/store";

/** The open design as a file, to open again anywhere. */
export function saveProjectFile() {
  const url = URL.createObjectURL(new Blob([exportProjectJson(useProject.getState().project)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "my-bot.poiara.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The install step in a browser that cannot install: how to carry this design, and this place in the guide, to a computer. */
export function Handoff() {
  const signedIn = useAccount((s) => s.status === "signedIn");
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  if (canFlash().ok) return null;
  const address = `${window.location.origin}/make`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };
  return (
    <section className="gd-handoff" aria-labelledby="gd-handoff-title">
      <h2 id="gd-handoff-title">Installing needs Chrome or Edge on a computer</h2>
      <ol>
        <li>
          On the computer, open <strong className="gd-address">{address}</strong>{" "}
          <button className="msg-btn" onClick={copy}>
            Copy address
          </button>{" "}
          <span role="status">{copied === "yes" ? "Copied." : copied === "no" ? "Couldn't copy. Type it on the computer." : ""}</span>
        </li>
        <li>
          Bring this design with you, either way:
          <div className="gd-ways">
            <div>
              <button className="secondary" onClick={saveProjectFile}>
                Download project file
              </button>
              <p className="small">Send it to the computer. There, press Start from a ready design, then Open project file.</p>
            </div>
            <div>
              {signedIn ? (
                <p>
                  <strong>You&apos;re signed in.</strong>
                </p>
              ) : (
                <p>
                  <strong>Sign in to sync</strong> <AccountButton />
                </p>
              )}
              <p className="small">{signedIn ? "Sign in on the computer too and open this design from Projects." : "Sign in here and on the computer. This design is then under Projects there."}</p>
            </div>
          </div>
        </li>
        <li>Press Build guide. The guide picks up at this step on the computer.</li>
      </ol>
    </section>
  );
}
