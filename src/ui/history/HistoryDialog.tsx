"use client";
import { useState, type FormEvent } from "react";
import type { Version, VersionKind } from "@/history/types";
import { AUTO_LIMIT, isEmptyDesign, isPinned, notCounted, sameDesign } from "@/history/version";
import { openSource } from "@/model/designs";
import { useProject } from "@/model/store";
import { MAX_NAME, deleteVersion, renameVersion, saveNamed, useHistory, useStorageNotice, versionsOf } from "@/stores/history";
import { TopbarDialogButton } from "../ext/TopbarDialogButton";
import { duplicateVersion, restoreAsking, usd, when } from "./actions";
import { Compare } from "./Compare";

const KIND: Record<VersionKind, string> = { named: "Saved by you", auto: "Automatic", printed: "Exported", installed: "Installed", bought: "Ordered" };

/** The top bar's "History" button and its dialog. */
export function HistoryButton() {
  const failed = useHistory((s) => s.writeError);
  const notice = useStorageNotice();
  const [short, why] = notice.kind === "unsaved" ? ["Design not saved", notice.text] : failed ? ["History not saved", failed] : ["Older versions removed", notice.text];
  return (
    <>
      <TopbarDialogButton label="History" Dialog={HistoryDialog} />
      {why && (
        <span className="hist-unsaved" role="status" title={why}>
          {short}
        </span>
      )}
    </>
  );
}

export function HistoryDialog({ onClose }: { onClose: () => void }) {
  const project = useProject((s) => s.project);
  const openId = useProject((s) => s.openId);
  const versions = useHistory((s) => versionsOf(openId, s.data));
  const writeError = useHistory((s) => s.writeError);
  const storage = useStorageNotice((s) => s.text);
  const [comparing, setComparing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const empty = isEmptyDesign(project);
  const unpriced = notCounted(versions.flatMap((v) => v.snapshot.parts));

  const save = (e: FormEvent) => {
    e.preventDefault();
    const label = name.trim();
    const saved = saveNamed(openSource(useProject.getState()), label) !== null;
    setMessage(saved ? `Saved "${label}".` : null);
    if (saved) setName("");
  };
  const restore = (v: Version) => {
    const said = restoreAsking(v);
    if (said === null) return;
    setMessage(said);
    setComparing(null);
  };
  const duplicate = (v: Version) => {
    duplicateVersion(v);
    onClose();
  };

  const compared = versions.find((v) => v.id === comparing);
  const notices = (
    <>
      {message && (
        <p role="status" className="hist-message">
          {message}
        </p>
      )}
      {[storage, writeError].map(
        (text) =>
          text && (
            <p key={text} role="alert" className="issue">
              {text}
            </p>
          ),
      )}
    </>
  );
  if (compared)
    return (
      <div className="hist">
        <button className="msg-btn" autoFocus onClick={() => setComparing(null)}>
          ← All versions
        </button>
        {notices}
        <Compare versionId={compared.id} />
        <div className="hist-actions">
          <button className="msg-btn" disabled={sameDesign(compared.snapshot, project)} onClick={() => restore(compared)}>
            Restore
          </button>
          <button className="msg-btn" onClick={() => duplicate(compared)}>
            Duplicate as new bot
          </button>
        </div>
      </div>
    );

  return (
    <div className="hist">
      <form className="hist-save" onSubmit={save}>
        <label>
          Version name
          <input value={name} maxLength={MAX_NAME} placeholder="Clock without the servo" disabled={empty} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary" disabled={empty || !name.trim()}>
          Save version
        </button>
      </form>
      {empty && <p className="note">Describe your bot first, then you can save versions of it.</p>}
      {notices}
      {versions.length === 0 ? (
        <p>No versions yet. Poiara saves one by itself before each bigger change, and you can save your own with a name.</p>
      ) : (
        <ul className="hist-list" aria-label="Versions">
          {versions.map((v) => (
            <VersionRow key={v.id} v={v} isOpen={sameDesign(v.snapshot, project)} onCompare={() => setComparing(v.id)} onRestore={() => restore(v)} onDuplicate={() => duplicate(v)} onSaid={setMessage} />
          ))}
        </ul>
      )}
      <p className="note">
        Saved in this browser only. The last {AUTO_LIMIT} automatic versions are kept; the others stay until you delete them. Prices are the US catalogue estimate from when each version was saved.{unpriced.length > 0 && ` Not counted, no price yet: ${unpriced.join(", ")}.`}
      </p>
    </div>
  );
}

type RowProps = { v: Version; isOpen: boolean; onCompare: () => void; onRestore: () => void; onDuplicate: () => void; onSaid: (message: string | null) => void };
function VersionRow({ v, isOpen, onCompare, onRestore, onDuplicate, onSaid }: RowProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const rename = (e: FormEvent) => {
    e.preventDefault();
    if (draft?.trim()) renameVersion(v.designId, v.id, draft);
    onSaid(null);
    setDraft(null);
  };
  const remove = () => {
    if (v.kind !== "auto") {
      const why = isPinned(v.kind) ? " It records a design you exported, installed or ordered parts for." : "";
      if (!confirm(`Delete the version "${v.label}"?${why} This can't be undone.`)) return;
    }
    deleteVersion(v.designId, v.id);
    onSaid(null);
  };
  const count = new Set(v.snapshot.parts.map((l) => l.partId)).size;
  return (
    <li className="hist-row">
      <div className="hist-head">
        {draft === null ? (
          <span className="hist-label">{v.label}</span>
        ) : (
          <form className="hist-rename" onSubmit={rename}>
            <input
              aria-label={`New name for ${v.label}`}
              value={draft}
              maxLength={MAX_NAME}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.preventDefault(); // keeps the dialog open
                setDraft(null);
              }}
            />
            <button className="msg-btn" disabled={!draft.trim()}>
              Save name
            </button>
            <button type="button" className="msg-btn" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </form>
        )}
        <span className="chip muted hist-kind">{KIND[v.kind]}</span>
      </div>
      <p className="hist-facts">
        <time dateTime={v.createdAt}>{when(v.createdAt)}</time> · {count} different {count === 1 ? "part" : "parts"} · {usd(v.partsCents)}
        {isOpen && <strong> · Same as the open design</strong>}
      </p>
      <div className="hist-actions">
        <button className="msg-btn" disabled={isOpen} onClick={onCompare}>
          Compare with current
        </button>
        <button className="msg-btn" disabled={isOpen} onClick={onRestore}>
          Restore
        </button>
        <button className="msg-btn" onClick={onDuplicate}>
          Duplicate as new bot
        </button>
        <button className="msg-btn" onClick={() => setDraft(v.label)}>
          Rename
        </button>
        <button className="msg-btn" onClick={remove}>
          Delete
        </button>
      </div>
    </li>
  );
}
