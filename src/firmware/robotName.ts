/** The name a robot is installed with: the design's own, or the one the app suggests for it. Pure. */
import { fitName } from "@/devices/fields";
import type { ProjectDoc } from "@/model/project";
import { suggestName } from "@/model/suggestName";

/** Undefined only for a design with nothing in it: the settings then name it themselves. */
export const robotName = (doc: ProjectDoc, designName = ""): string | undefined => fitName(designName) || fitName(suggestName(doc)) || undefined;
