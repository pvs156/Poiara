/** Stream F's files in the build pack (the paths it may write are in ./run.ts). Owner: stream F. */
import type { PackContributor } from "./types";

export const pack: PackContributor = { files: () => [] };
