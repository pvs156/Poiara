"use client";
/** A link named a project that isn't in this browser. When the account brings it, this offers to open it. */
import { useProject } from "@/model/store";
import { currentId } from "@/stores/history";
import { openProject, useMissing } from "./start";
import "./missing.css";

export function MissingProject() {
  const id = useMissing((s) => s.id);
  const here = useProject((s) => id !== null && s.designs.some((d) => d.id === currentId(id)));
  return (
    <div className={id === null ? "missing off" : "missing"}>
      {/* Always in the page, so that what appears in it is read out. */}
      <span role="status">{id === null ? "" : here ? "The project you asked for is here now." : "That project isn't in this browser."}</span>
      {id !== null && here && (
        <button className="secondary" onClick={() => void openProject(id)}>
          Open it
        </button>
      )}
      {id !== null && (
        <button className="ghost" aria-label="Dismiss" onClick={() => useMissing.setState({ id: null })}>
          ✕
        </button>
      )}
    </div>
  );
}
