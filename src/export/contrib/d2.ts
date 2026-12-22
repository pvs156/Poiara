/** Stream D2's files in the build pack (the paths it may write are in ./run.ts). Owner: stream D2. */
import { shoppingChecklistHtml } from "@/sourcing/checklist";
import type { PackContributor } from "./types";

export const pack: PackContributor = {
  files: ({ doc, designName, createdAt, timeZone, inventory }) =>
    doc.parts.length ? [{ path: "parts/shopping-checklist.html", data: shoppingChecklistHtml({ doc, designName, createdAt, timeZone, inventory }) }] : [],
};
