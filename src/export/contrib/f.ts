/** Stream F's files in the build pack (the paths it may write are in ./run.ts). Owner: stream F. */
import { reportText } from "@/check/reportText";
import type { PackContributor } from "./types";

/** FEASIBILITY.txt: the Check tab's rows. A pack made without checks has no report, rather than an empty clean one. */
export const pack: PackContributor = { files: ({ doc, designName, createdAt, checks }) => (checks.length ? [{ path: "FEASIBILITY.txt", data: reportText({ doc, designName, createdAt, checks }) }] : []) };
