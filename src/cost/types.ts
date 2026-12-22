/** The cost estimate every surface reads. Pure types. Owner: stream D1. Amounts are integer US cents; null means unknown and is never added as 0. */
import type { ProjectDoc } from "@/model/project";
import type { OwnedItem } from "@/inventory/types";

export type CostInput = { doc: ProjectDoc; inventory: OwnedItem[]; /** Solid volume of each printed piece, or null while the model is not built. */ pieceVolumesMm3: number[] | null };

export type CostLine = {
  key: string;
  group: "electronics" | "connectors" | "tools" | "print" | "shipping" | "tax" | "recurring";
  name: string;
  qtyNeeded: number;
  qtyAcquired: number;
  packSize: number;
  packsToBuy: number;
  unitCents: number | null;
  fullCents: number | null;
  remainingCents: number | null;
  source: "catalog" | "yours" | "unknown";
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
  /** What is not in the totals because its price is not known, by name. */
  unknown: string[];
};
