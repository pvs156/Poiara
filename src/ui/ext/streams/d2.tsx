"use client";
/** Stream D2's extensions: tab panels, top-bar items, slots, a mount and event listeners. Owner: stream D2. */
import { ChecklistButton } from "@/ui/sourcing/ChecklistButton";
import { KitRow } from "@/ui/sourcing/KitRow";
import { PartsTop } from "@/ui/sourcing/PartsTop";
import { RowDetail } from "@/ui/sourcing/RowDetail";
import { RowStatus } from "@/ui/sourcing/RowStatus";
import { SourcingUpkeep } from "@/ui/sourcing/SourcingUpkeep";
import type { StreamExt } from "../types";

export const ext: StreamExt = {
  slots: {
    "parts.top": PartsTop,
    "parts.rowBadge": RowStatus,
    "parts.rowDetail": RowDetail,
    "parts.bottom": ChecklistButton,
    "guide.kitRow": KitRow,
  },
  mount: SourcingUpkeep,
};
