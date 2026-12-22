"use client";
/** The buttons under a reply. */
import { runAction } from "@/chat/send";
import type { ChatAction } from "@/chat/outcome";
import { useProject } from "@/model/store";
import { liveActions } from "./chatActions";
import { openRule, openTab } from "./open";

function carryOut(a: ChatAction): void {
  if (a.kind === "preview") openRule("preview-rule", a.ruleId);
  else if (a.kind === "edit-rule") openRule("edit-rule", a.ruleId);
  else if (a.kind === "costs") openTab("parts");
  else if (a.kind === "printer") openTab("export");
  else runAction(a);
}

/** `latest`: the newest reply, whose preview is the next thing to do. `busy`: a message is being handled. */
export function ReplyButtons({ actions, latest, busy }: { actions: ChatAction[]; latest: boolean; busy: boolean }) {
  const live = liveActions(actions, useProject((s) => s.project));
  if (!live.length) return null;
  return (
    <div className="msg-actions" role="group" aria-label="What next">
      {live.map((a) => (
        <button key={`${a.kind}:${"ruleId" in a ? a.ruleId : "what" in a ? a.what : ""}`} className={latest && a.kind === "preview" ? "msg-btn strong" : "msg-btn"} disabled={busy && (a.kind === "allow" || a.kind === "keep-until-dismissed")} onClick={() => carryOut(a)}>
          {a.label}
        </button>
      ))}
    </div>
  );
}
