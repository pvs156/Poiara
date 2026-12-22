/** Do two designs have the same parts, wiring and body? Pure. */
import { newProject, type ProjectDoc } from "@/model/project";
import { buildRevisionOf, type DesignSnapshot } from "@/model/v1/revision";

/** A design to install from a stored copy of its design fields. */
export const docOf = (s: DesignSnapshot): ProjectDoc => ({ ...newProject(s.prompt), ...s, layout: s.layout ?? "zones" });

/** Then one can be installed over the other with nothing rewired or reprinted. */
export const sameHardware = (a: DesignSnapshot, b: DesignSnapshot): boolean => buildRevisionOf(docOf(a)) === buildRevisionOf(docOf(b));
