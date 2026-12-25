/** How a stream adds files to the build pack without editing buildPack.ts. Pure types. */
import type { ProjectDoc } from "@/model/project";
import type { BuiltPiece } from "@/geometry/build";
import type { Readiness } from "@/model/readiness";
import type { Check } from "@/feasibility/types";
import type { OwnedItem } from "@/inventory/types";
import type { PackFirmware } from "../buildPack";

/** What every contributor is given: the design as it is being packed, and what the Export tab knows about it. */
export type PackContext = {
  doc: ProjectDoc;
  designName: string;
  pieces: BuiltPiece[];
  firmware: PackFirmware | null;
  stills: Record<string, string>;
  timeZone?: string;
  readiness?: Readiness;
  checks: Check[];
  inventory: OwnedItem[];
  /** A picture of each printed piece (a data URL), where there are 3D graphics. */
  pictures?: Record<string, string>;
  createdAt: string;
};
/** `path` is relative to the pack's root, with forward slashes. */
export type PackFile = { path: string; data: string | Uint8Array };
export type PackContributor = { files: (ctx: PackContext) => PackFile[] | Promise<PackFile[]> };
