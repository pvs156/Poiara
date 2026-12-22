"use client";
import { matchKind } from "@/inventory/match";
import type { PartId } from "@/model/ids";
import { useInventoryMatch } from "./useInventoryMatch";

/** In the guide's "Check your kit" step: a word beside each part the builder already has in full. */
export function KitRow({ partId }: { partId: PartId }) {
  const { match } = useInventoryMatch(partId);
  if (!match || matchKind(match) !== "have") return null;
  return <strong className="inv-verdict inv-have inv-kit">You have this</strong>;
}
