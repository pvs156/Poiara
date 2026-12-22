"use client";
/** Stream I's extensions: "My robots" in the top bar, the guide's install step, and the warning before leaving mid-install. Owner: stream I. */
import type { StreamExt } from "../types";
import { InstallGuard } from "@/ui/robots/installing";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { MyRobotsButton } from "@/ui/robots/MyRobots";

export const ext: StreamExt = { topbar: [{ id: "robots", Item: MyRobotsButton }], slots: { "guide.install": InstallPanel }, mount: InstallGuard };
