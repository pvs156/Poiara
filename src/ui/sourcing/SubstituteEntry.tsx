"use client";
import { useState } from "react";
import { getPart } from "@/catalog/parts";
import { buyLinks } from "@/catalog/regions";
import { partWord, substituteFor } from "@/catalog/substitutes";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import { SearchLinks } from "./SearchLinks";
import { SubstitutePanel } from "./SubstitutePanel";

/** The approved alternative to a part, with a preview of the swap, or why there is none. With `quietWhenNone` it shows only a real alternative. */
export function SubstituteEntry({ partId, quietWhenNone = false }: { partId: PartId; quietWhenNone?: boolean }) {
  const region = useProject((s) => s.project.region) ?? "US";
  const chosen = useProject((s) => s.project.substitutes?.find((x) => x.to === partId));
  const [open, setOpen] = useState(false);
  const found = substituteFor(partId);
  if (chosen)
    return quietWhenNone ? null : (
      <p className="sub-none">
        <strong>You chose this in place of the {partWord(chosen.from)}.</strong> “Switch back” is above the parts list.
      </p>
    );
  if (typeof found === "string")
    return quietWhenNone ? null : (
      <p className="sub-none">
        <strong>Seller has a different one?</strong> {found}
      </p>
    );
  return (
    <div className="sub-option">
      <strong>Seller has a different one?</strong>
      <p>
        You can use the {getPart(found.to).name}. <span className="sub-label">{found.label}</span>
      </p>
      <p>{found.note}</p>
      <SearchLinks links={buyLinks(getPart(found.to), region)} />
      {open ? (
        <SubstitutePanel partId={partId} onClose={() => setOpen(false)} />
      ) : (
        <button type="button" className="msg-btn" onClick={() => setOpen(true)}>
          See what changes
        </button>
      )}
    </div>
  );
}
