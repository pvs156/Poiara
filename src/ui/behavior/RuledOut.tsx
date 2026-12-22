"use client";
/** "You asked for no sound", with the control that allows it again. The same one wherever something is ruled out. */
import { EXCLUSIONS } from "@/derive/resolve";
import type { ExclusionId } from "@/model/v1/brief";
import { editDesign } from "../workspace/editDesign";
import "../workspace/promise.css";
import { askedFor } from "./exclusions";

export function RuledOut({ what, text }: { what: ExclusionId[]; /** Said instead, for something that only needs what was ruled out. */ text?: string }) {
  if (!what.length) return null;
  return (
    <p className="pr-ruled">
      <span>{text ?? `${askedFor(what)}.`}</span>
      {what.map((x) => (
        <button key={x} className="msg-btn" onClick={() => editDesign([{ kind: "set_exclusions", add: [], remove: [x], origin: "settings" }])}>
          {EXCLUSIONS[x].allow}
        </button>
      ))}
    </p>
  );
}
