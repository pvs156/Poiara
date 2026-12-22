/** What a firmware release says about itself. Pure. */
import { z } from "zod";
import type { FirmwareManifest } from "./manifest";

/** firmware/release-notes.json, written by hand: what is new, in plain words. The build copies it into the manifest. */
export const ReleaseNotesSchema = z.object({ notes: z.array(z.string().min(1).max(200)).min(1).max(12) });

/** "abc1234, built Dec 20, 2026": versions are not in any order a person can see, so the day tells which is newer. */
export function versionText(m: Pick<FirmwareManifest, "version" | "builtAt">): string {
  const day = new Date(m.builtAt);
  return Number.isNaN(day.getTime()) ? m.version : `${m.version}, built ${day.toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" })}`;
}

export type Release = NonNullable<FirmwareManifest["releases"]>[number];
export const NO_EARLIER = "No earlier version available yet.";

/** Earlier versions, only when the manifest names them. V1 keeps no old binaries, so it names none. */
export const earlierReleases = (m: Pick<FirmwareManifest, "version" | "releases"> | null): Release[] => (m?.releases ?? []).filter((r) => r.version !== m!.version);
