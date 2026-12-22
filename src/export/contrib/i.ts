/** Stream I's files in the build pack (the paths it may write are in ./run.ts). Owner: stream I. */
import type { PackContributor } from "./types";

export const pack: PackContributor = { files: () => [] };
