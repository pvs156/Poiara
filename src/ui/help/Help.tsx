"use client";
/** "Help": a few answers first, then a request on GitHub that the person sees in full before it opens. */
import { useCallback, useEffect, useState } from "react";
import { deviceForDesign } from "@/devices/query";
import { loadManifest } from "@/firmware/install";
import { answersFor, type Doing } from "@/help/answers";
import { browserName, issueText, issueUrl } from "@/help/issue";
import { useProject } from "@/model/store";
import { revisionOf } from "@/model/v1/revision";
import { useDevices } from "@/stores/devices";
import { TopbarDialogButton } from "../ext/TopbarDialogButton";
import "./help.css";

/** What this design's robot runs, or else what the site would install. */
function useFirmwareVersion(): string | null {
  const openId = useProject((s) => s.openId);
  const installed = useDevices((s) => deviceForDesign(s.data.devices, openId)?.installed?.firmwareVersion ?? null);
  const [offered, setOffered] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadManifest().then((m) => live && setOffered(m?.version ?? null));
    return () => {
      live = false;
    };
  }, []);
  return installed ?? offered;
}

function Help({ doing }: { doing?: Doing }) {
  const project = useProject((s) => s.project);
  const facts = { revision: project.parts.length ? revisionOf(project) : null, firmware: useFirmwareVersion(), browser: browserName(navigator.userAgent) };
  return (
    <div className="help">
      {answersFor(project, doing).map((a) => (
        <details key={a.question}>
          <summary>{a.question}</summary>
          <ul>
            {a.fixes.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </details>
      ))}
      <h3>Still stuck?</h3>
      <p>Ask on GitHub. Your question will be public, and you need a GitHub account. It starts with this text, which you can change before you send it:</p>
      <pre data-testid="help-request" tabIndex={0} aria-label="What your question starts with">
        {issueText(facts)}
      </pre>
      <p>
        <a className="help-go" href={issueUrl(facts)} target="_blank" rel="noreferrer">
          Continue on GitHub
        </a>
      </p>
    </div>
  );
}

export function HelpButton({ doing }: { doing?: Doing }) {
  // The same component from render to render: a new one would close the answers that are open.
  const Dialog = useCallback(() => <Help doing={doing} />, [doing]);
  return <TopbarDialogButton label="Help" Dialog={Dialog} />;
}
