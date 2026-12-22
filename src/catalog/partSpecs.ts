/** What a bought part must match, and how to check it on arrival. Pure. Owner: stream D2. This first version has no specs. */
import type { PartId } from "@/model/ids";

export type PartSpec = {
  /** What the listing must say for the part to fit (connector, variant, pin labels, rating, size). */
  mustMatch: string[];
  rejectIf: string[];
  solder: "none" | "may-need" | "needs";
  /** Bumped when the spec's meaning changes: a purchase recorded at an older number asks for a re-check. */
  specRev: number;
  /** The receiving checks. */
  checks: { id: string; text: string }[];
};

export const partSpec: (id: PartId) => PartSpec | null = () => null;
