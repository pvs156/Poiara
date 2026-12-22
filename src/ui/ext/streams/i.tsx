"use client";
/** Stream I's extensions: "My robots" in the top bar, and the guide's install step. Owner: stream I. */
import type { StreamExt } from "../types";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { MyRobotsButton } from "@/ui/robots/MyRobots";

export const ext: StreamExt = { topbar: [{ id: "robots", Item: MyRobotsButton }], slots: { "guide.install": InstallPanel } };
