"use client";
/** The buttons under a reply. */
import { runAction } from "@/chat/send";
import type { ChatAction } from "@/chat/outcome";
import { asItWas } from "@/history/version";
import { useProject } from "@/model/store";
import type { Past } from "../make/versions";
import type { PastVersion } from "../state";
import { liveActions, pastActions } from "./chatActions";
import { openRule, openTab } from "./open";

function carryOut(a: ChatAction, version?: PastVersion): void {
  if (a.kind === "preview") openRule("preview-rule", a.ruleId, version);
  else if (a.kind === "edit-rule") openRule("edit-rule", a.ruleId);
  else if (a.kind === "costs") openTab("parts");
  else if (a.kind === "printer") openTab("export");
  else {
    // Its button goes away: the next thing to do is to say something.
    document.querySelector<HTMLElement>(".chat textarea, .chat input[type=text]")?.focus();
    runAction(a);
  }
}

/** `latest`: the newest reply, whose preview is the next thing to do. `busy`: a message is being handled. `past`: the version it belongs to, when that is not on show. */
export function ReplyButtons({ actions, latest, busy, past = null }: { actions: ChatAction[]; latest: boolean; busy: boolean; past?: Past | null }) {
  const project = useProject((s) => s.project);
  const saved = past?.saved;
  // An idea is an answer to the last thing said: once the talk has moved on, it goes.
  const live = !past ? liveActions(latest ? actions : actions.filter((a) => a.kind !== "idea"), project) : saved && project.parts.length ? pastActions(actions, asItWas(project, saved.snapshot)) : [];
  if (!live.length) return null;
  return (
    <div className="msg-actions" role="group" aria-label="What next">
      {live.map((a) => (
        <button key={`${a.kind}:${"ruleId" in a ? a.ruleId : "what" in a ? a.what : "idea" in a ? a.idea : ""}`} className={latest && !past && a.kind === "preview" ? "msg-btn strong" : "msg-btn"} disabled={busy && ["idea", "allow", "keep-until-dismissed", "without-nodding", "move-rule"].includes(a.kind)} onClick={() => carryOut(a, past && saved ? { id: saved.id, name: past.name } : undefined)}>
          {a.label}
        </button>
      ))}
    </div>
  );
}
