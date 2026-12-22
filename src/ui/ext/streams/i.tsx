"use client";
/** Stream I's extensions: tab panels, top-bar items, slots, a mount and event listeners. Owner: stream I. */
import type { StreamExt } from "../types";
import { InstallPanel } from "@/ui/robots/InstallPanel";

export const ext: StreamExt = { slots: { "guide.install": InstallPanel } };
