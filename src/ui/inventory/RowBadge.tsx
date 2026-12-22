"use client";
import { getPart } from "@/catalog/parts";
import type { BomRow } from "@/derive/selectParts";
import { firstOf, leftToBuy, matchKind } from "@/inventory/fit";
import { useProject } from "@/model/store";
import { acquiredQty } from "@/model/v1/sourcing";
import { openWorkshop } from "../ext/Workshop";
import { editRequest } from "./requests";
import { useInventoryMatch } from "./useInventoryMatch";

/** On each row of the Parts tab: what the design needs, what the builder has of it, and what is left to buy. */
export function RowBadge({ row }: { row: BomRow }) {
  const { match, items } = useInventoryMatch(row.partId);
  const ordered = useProject((s) => acquiredQty(s.project.sourcing, row.partId));
  if (!match) return null;
  const kind = matchKind(match);
  const about = kind === "maybe" ? firstOf(items, row.partId, "uncertain") : kind === "no-fit" ? firstOf(items, row.partId, "rejected") : undefined;
  return (
    <span className="inv-badge">
      <span className="inv-counts">{`Need ${match.required} · Have ${match.reuse} · To buy ${leftToBuy(match, ordered)}${ordered ? ` (${ordered} ordered)` : ""}`}</span>
      {kind === "have" || kind === "maybe" || kind === "no-fit" ? " " : null}
      {kind === "have" && <strong className="inv-verdict inv-have">You have this</strong>}
      {kind === "maybe" && <strong className="inv-verdict inv-maybe">Might be yours — check it</strong>}
      {kind === "no-fit" && <strong className="inv-verdict inv-no-fit">{match.reuse > 0 ? "Some of yours do not fit" : "Yours does not fit"}</strong>}
      {about && (
        <span className="inv-reason">
          {match.reason}{" "}
          <button className="linkish inv-edit" aria-label={`Edit your ${getPart(row.partId).name}`} onClick={() => openWorkshop(editRequest(about.id))}>
            Edit
          </button>
        </span>
      )}
    </span>
  );
}
