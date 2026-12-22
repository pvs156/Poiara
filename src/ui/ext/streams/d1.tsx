"use client";
/** Stream D1's extensions: tab panels, top-bar items, slots, a mount and event listeners. Owner: stream D1. */
import type { StreamExt } from "../types";
import { KitRow } from "../../inventory/KitRow";
import { RowBadge } from "../../inventory/RowBadge";
import { RowDetail } from "../../inventory/RowDetail";
import { WorkshopParts } from "../../inventory/WorkshopParts";

export const ext: StreamExt = {
  slots: {
    "workshop.section": WorkshopParts,
    "parts.rowBadge": RowBadge,
    "parts.rowDetail": RowDetail,
    "guide.kitRow": KitRow,
  },
};
