"use client";
import { getPart } from "@/catalog/parts";
import { canBeOwned } from "@/catalog/roles";
import type { BomRow } from "@/derive/selectParts";
import { useInventory } from "@/stores/inventory";
import { openWorkshop } from "../ext/Workshop";
import { addRequest, editRequest } from "./requests";
import { checkedLabel } from "./words";

/** In a parts row's Details: what is already recorded for this part, and the way to record one. */
export function RowDetail({ row }: { row: BomRow }) {
  const items = useInventory((s) => s.data.items);
  const part = getPart(row.partId);
  if (!canBeOwned(row.partId)) return <p className="note">Only some designs use this part, so it can&apos;t be added to Parts I have.</p>;
  const mine = items.filter((i) => i.partId === row.partId);
  return (
    <div className="inv-detail">
      {mine.length > 0 && (
        <ul className="inv-mine" aria-label={`Your ${part.name}`}>
          {mine.map((i) => (
            <li key={i.id}>
              {`You recorded ${i.qty} · ${checkedLabel(i)} `}
              <button className="linkish inv-edit" aria-label={`Edit your ${part.name}`} onClick={() => openWorkshop(editRequest(i.id))}>
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
      <button className="msg-btn" aria-label={`${mine.length ? "I have another" : "I have this"}: ${part.name}`} onClick={() => openWorkshop(addRequest(row.partId))}>
        {mine.length ? "I have another" : "I have this"}
      </button>
    </div>
  );
}
