"use client";
/** Stream A's extensions: the robot library in the empty state and the top bar, and the template label. Owner: stream A. */
import type { StreamExt } from "../types";
import { LibraryCards } from "@/ui/library/LibraryCards";
import { LibraryButton } from "@/ui/library/LibraryDialog";
import { TemplateLabel } from "@/ui/library/TemplateLabel";

export const ext: StreamExt = {
  topbar: [{ id: "library", Item: LibraryButton }],
  slots: { "empty.main": LibraryCards, "topbar.afterBadge": TemplateLabel },
};
