"use client";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";

/** What the page calls the open design. */
export const useDesignName = (): string =>
  useProject((s) => {
    const d = s.designs.find((x) => x.id === s.openId);
    return (d ? displayName(d) : "Untitled bot").replace(/\*/g, "");
  });
