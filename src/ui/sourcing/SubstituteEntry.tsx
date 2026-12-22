"use client";
import { getPart } from "@/catalog/parts";
import { buyLinks } from "@/catalog/regions";
import { substituteFor } from "@/catalog/substitutes";
import type { PartId } from "@/model/ids";
import { useProject } from "@/model/store";
import { SearchLinks } from "./SearchLinks";

/**
 * The approved alternative to a part, or why there is none. With `quietWhenNone` it shows only a real alternative.
 * Item 6 adds the preview and "Use this" here.
 */
export function SubstituteEntry({ partId, quietWhenNone = false }: { partId: PartId; quietWhenNone?: boolean }) {
  const region = useProject((s) => s.project.region) ?? "US";
  const found = substituteFor(partId);
  if (typeof found === "string") return quietWhenNone ? null : <p className="sub-none">{found}</p>;
  return (
    <div className="sub-option">
      <strong>Approved alternative: {found.label}</strong>
      <p>{found.note}</p>
      <SearchLinks links={buyLinks(getPart(found.to), region)} />
    </div>
  );
}
