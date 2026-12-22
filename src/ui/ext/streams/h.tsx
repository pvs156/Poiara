"use client";
/** Stream H's extensions: tab panels, top-bar items, slots, a mount and event listeners. Owner: stream H. */
import type { StreamExt } from "../types";
import { onInstalled } from "@/ui/guide/designPatch";

export const ext: StreamExt = { on: { "install:succeeded": onInstalled } };
