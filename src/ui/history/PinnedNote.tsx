"use client";
import { createContext, useContext, useMemo, useState } from "react";
import type { Version } from "@/history/types";
import type { PinnedKind } from "@/history/version";
import { buildRevisionOf, revisionOf } from "@/model/v1/revision";
import { newProject } from "@/model/project";
import { useProject } from "@/model/store";
import { latestOf, useHistory, versionsOf } from "@/stores/history";
import { Sheet } from "../ext/TopbarDialogButton";
import { Compare } from "./Compare";

/** What the person did, after "since you" and after "the version you". */
const DID: Record<PinnedKind, { since: string; version: string }> = {
  bought: { since: "marked parts as ordered", version: "ordered parts for" },
  printed: { since: "exported it for printing", version: "exported" },
  installed: { since: "installed it on a bot", version: "installed" },
};
const ORDER = ["bought", "printed", "installed"] as const satisfies readonly PinnedKind[];
const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]);

type Changed = { kinds: PinnedKind[]; v: Version; sameBuild: boolean };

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
    // One line per design: ordering, exporting and installing the same one is said once.
    const lines = new Map<string, Changed>();
    for (const kind of ORDER) {
      const v = latestOf(versions, kind);
      if (!v || v.revision === now) continue;
      const line = lines.get(v.revision);
      if (line) line.kinds.push(kind);
      else lines.set(v.revision, { kinds: [kind], v, sameBuild: buildRevisionOf({ ...newProject(""), ...v.snapshot }) === buildRevisionOf(project) });
    }
    return [...lines.values()];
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
          {changed.map(({ kinds, v, sameBuild }) => (
            <li key={v.id}>
              <span>
                {`This design has changed since you ${list(kinds.map((k) => DID[k].since))}.`}
                {sameBuild && " Same parts, wiring and body."}
              </span>
              <button className="msg-btn" aria-label={`Compare with the version you ${list(kinds.map((k) => DID[k].version))}`} onClick={() => setComparing(v.id)}>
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
