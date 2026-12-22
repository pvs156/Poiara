/** The cost estimate every surface reads. Pure types. Owner: stream D1. Amounts are integer US cents; null means unknown and is never added as 0. */
import type { ProjectDoc } from "@/model/project";
import type { OwnedItem } from "@/inventory/types";

export type CostInput = { doc: ProjectDoc; inventory: OwnedItem[]; /** Solid volume of each printed piece, or null while the model is not built. */ pieceVolumesMm3: number[] | null };

export type CostLine = {
  key: string;
  group: "electronics" | "connectors" | "tools" | "print" | "shipping" | "tax" | "recurring";
  name: string;
  qtyNeeded: number;
  /** Owned and fitting, plus ordered, received or checked for this design. Can be more than is needed. */
  qtyAcquired: number;
  /** Pieces in one pack. For a `soldBy` "bag" at the builder's own price: the fewest the bag must hold. */
  packSize: number;
  /** Whole packs still to buy, after what is acquired. */
  packsToBuy: number;
  /** The price of one pack. */
  unitCents: number | null;
  fullCents: number | null;
  remainingCents: number | null;
  source: "catalog" | "yours" | "unknown";
  /** A shop sells this by the pack or bag, of a size nobody has given: the builder's own price is for a whole one. */
  soldBy?: "pack" | "bag";
  /** One plain sentence about this line, where there is something to say. */
  note?: string;
};

export type CostEstimate = {
  currency: "USD";
  basis: "US catalogue estimate";
  /** The date the catalogue prices were last checked against a store, or null: not yet checked. */
  checkedOn: string | null;
  lines: CostLine[];
  /** Whole packs to build from nothing. */
  fullCents: number;
  /** Whole packs after subtracting what is already acquired. */
  remainingCents: number;
  /** What is not in the totals because its price is not known, by name. Running costs are never in the totals, so they are not listed here. */
  unknown: string[];
};
