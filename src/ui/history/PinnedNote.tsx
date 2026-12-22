"use client";
import { createContext, useContext, useMemo, useState } from "react";
import { PINNED_KINDS, type PinnedKind } from "@/history/version";
import { buildRevisionOf, revisionOf } from "@/model/v1/revision";
import { newProject } from "@/model/project";
import { useProject } from "@/model/store";
import { latestOf, useHistory, versionsOf } from "@/stores/history";
import { Sheet } from "../ext/TopbarDialogButton";
import { when } from "./actions";
import { Compare } from "./Compare";

const SINCE: Record<PinnedKind, { text: string; compare: string }> = {
  bought: { text: "you marked parts as ordered", compare: "Compare with the version you ordered parts for" },
  printed: { text: "you exported it for printing", compare: "Compare with the version you exported" },
  installed: { text: "it was installed on a bot", compare: "Compare with the version on the bot" },
};

/** The version the note's dialog compares with (Sheet takes a component without props). */
const Target = createContext("");
function CompareBody() {
  return <Compare versionId={useContext(Target)} />;
}

/** On the Parts and Export tabs and in the guide: the open design is no longer the one ordered, exported or installed. */
export function PinnedNote() {
  const project = useProject((s) => s.project);
  const openId = useProject((s) => s.openId);
  const versions = useHistory((s) => versionsOf(openId, s.data));
  const writeError = useHistory((s) => s.writeError);
  const [comparing, setComparing] = useState<string | null>(null);
  const changed = useMemo(() => {
    const now = revisionOf(project);
    return PINNED_KINDS.flatMap((kind) => {
      const v = latestOf(versions, kind);
      if (!v || v.revision === now) return [];
      return [{ kind, v, sameBuild: buildRevisionOf({ ...newProject(""), ...v.snapshot }) === buildRevisionOf(project) }];
    });
  }, [project, versions]);
  if (!changed.length && !writeError) return null;
  return (
    <>
      {writeError && (
        <p role="alert" className="issue hist-alert">
          Design history: {writeError}
        </p>
      )}
      {changed.length > 0 && (
        <ul className="hist-pinned" aria-label="Changes since you ordered, exported or installed">
          {changed.map(({ kind, v, sameBuild }) => (
            <li key={kind}>
              <span>
                This design has changed since {SINCE[kind].text} ({when(v.createdAt)}).{sameBuild && " The parts, wiring and body are the same."}
              </span>
              <button className="msg-btn" aria-label={SINCE[kind].compare} onClick={() => setComparing(v.id)}>
                Compare
              </button>
            </li>
          ))}
        </ul>
      )}
      {comparing && (
        <Target.Provider value={comparing}>
          <Sheet title="Compare" Dialog={CompareBody} onClose={() => setComparing(null)} />
        </Target.Provider>
      )}
    </>
  );
}
