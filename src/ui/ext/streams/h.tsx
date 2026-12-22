"use client";
/** Stream H's extensions: tab panels, top-bar items, slots, a mount and event listeners. Owner: stream H. */
import type { StreamExt } from "../types";
import { onInstalled } from "@/ui/guide/designPatch";
import { OpenProjectFile } from "@/ui/guide/OpenProjectFile";

export const ext: StreamExt = { slots: { "empty.main": OpenProjectFile }, on: { "install:succeeded": onInstalled } };
