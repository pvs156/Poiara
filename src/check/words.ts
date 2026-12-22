/** Naming parts in a sentence, for the report's rows. Pure. */
import { getPart } from "@/catalog/parts";
import type { PartId } from "@/model/ids";

export const listOf = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
/** "the X and the Y", or a count when there are too many to read. */
export const partList = (ids: PartId[]) => (ids.length > 3 ? `${ids.length} of the parts` : listOf(ids.map((id) => `the ${getPart(id).name}`)));
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
