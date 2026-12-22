/**
 * The feasibility checks every stream contributes and the report (stream F) renders. Pure types.
 * Rules: `unknown` is the honest default, and missing input is never `pass`. No check may produce or imply "tested",
 * and no check reads or writes readiness. Only a `fail` with `blocks: true` stops export and install.
 */
import type { PieceName } from "@/model/ids";
import type { ProjectDoc } from "@/model/project";
import type { TabId } from "@/model/v1/tabs";
import type { OwnedItem } from "@/inventory/types";

export type CheckStatus = "pass" | "fail" | "unknown";
export type CheckGroup = "requirements" | "parts" | "power" | "wiring" | "fit" | "motion" | "printer" | "budget" | "soldering" | "online" | "measurements" | "behavior" | "purchases";
/** A way out: a tab to go to, or a pure patch the report applies after the usual built-bot confirm. */
export type CheckFix = { label: string; tab?: TabId; patch?: (doc: ProjectDoc) => Partial<ProjectDoc> };
export type Check = {
  /** "<stream>.<name>": unique and stable. */
  id: string;
  group: CheckGroup;
  label: string;
  status: CheckStatus;
  /** One plain sentence. It says "from datasheet figures" or "you confirmed" where that is the source. */
  detail: string;
  fix?: CheckFix;
  /** true: a "fail" also stops export and install. */
  blocks?: boolean;
};
export type CheckContext = {
  doc: ProjectDoc;
  designName: string;
  /** What useDerived already computes. */
  fitIssues: string[];
  pinError: string | null;
  inventory: OwnedItem[];
  /** The built pieces, or null while the model is not current. */
  pieces: { name: PieceName; positions: Float32Array; volume: number }[] | null;
};
export type CheckProvider = (ctx: CheckContext) => Check[];
