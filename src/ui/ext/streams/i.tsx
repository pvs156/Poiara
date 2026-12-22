"use client";
/** Stream I's extensions: "My robots" in the top bar, the guide's install step, and what stays on the page while an install runs. Owner: stream I. */
import type { StreamExt } from "../types";
import { InstallMount } from "@/ui/robots/InstallMount";
import { InstallPanel } from "@/ui/robots/InstallPanel";
import { MyRobotsButton } from "@/ui/robots/MyRobots";

export const ext: StreamExt = { topbar: [{ id: "robots", Item: MyRobotsButton }], slots: { "guide.install": InstallPanel }, mount: InstallMount };
