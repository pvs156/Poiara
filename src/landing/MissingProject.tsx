"use client";
/**
 * A link named a project that isn't in this browser: when the account brings it, this offers to open it. Otherwise, a
 * project of the person's own that can't be opened here.
 */
import { useProject } from "@/model/store";
import { currentId } from "@/stores/history";
import { useKept } from "@/stores/keep";
import { openProject, useMissing } from "./start";
import "./missing.css";

export function MissingProject() {
  const id = useMissing((s) => s.id);
  const here = useProject((s) => id !== null && s.designs.some((d) => d.id === currentId(id)));
  const kept = useKept((s) => s.text);
  return (
    <div className={id === null && !kept ? "missing off" : "missing"}>
      {/* Always in the page, so that what appears in it is read out. */}
      <span role="status">{id === null ? kept : here ? "The project you asked for is here now." : "That project isn't in this browser."}</span>
      {id !== null && here && (
        <button className="secondary" onClick={() => void openProject(id)}>
          Open it
        </button>
      )}
      {(id !== null || kept) && (
        <button className="ghost" aria-label="Dismiss" onClick={() => (id === null ? useKept.setState({ text: null }) : useMissing.setState({ id: null }))}>
          ✕
        </button>
      )}
    </div>
  );
}
