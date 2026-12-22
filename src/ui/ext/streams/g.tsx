"use client";
/** Stream G's extensions: tab panels, top-bar items, slots, a mount and event listeners. Owner: stream G. */
import type { StreamExt } from "../types";
import { BehaviorTab } from "@/ui/behavior/BehaviorTab";
import { InstallNote, PackLine } from "@/ui/behavior/InstallNote";
import { SimulateTab } from "@/ui/sim/SimulateTab";
import { TestClockKeeper } from "@/ui/sim/testClock";

export const ext: StreamExt = {
  tabs: { behavior: BehaviorTab, simulate: SimulateTab },
  slots: { "guide.top": InstallNote, "export.packList": PackLine },
  mount: TestClockKeeper,
};
