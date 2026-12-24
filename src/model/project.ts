import { z } from "zod";
import { FEATURE_IDS, PART_IDS, STYLE_IDS } from "./ids";
import { COUNTRY_CODES } from "@/catalog/regions";
import { soft } from "./v1/soft";
import { TemplateRefSchema } from "./v1/template";
import { IntakeSchema } from "./v1/intake";
import { CostsSchema } from "./v1/costs";
import { SourcingSchema } from "./v1/sourcing";
import { SubstitutesSchema } from "./v1/substitutes";
import { PrinterProfileSchema } from "./v1/printer";
import { MeasuredSchema } from "./v1/measured";
import { BehaviorSchema } from "./v1/behavior";
import { SimSchema } from "./v1/sim";
import { CommissionSchema } from "./v1/commission";
import { BriefSchema } from "./v1/brief";

/** A colour by name or as #hex: it is written into drawings, and a design can come from a stranger's file. */
const COLOUR = /^#?[a-z0-9 -]{1,30}$/i;

export const ShellParamsSchema = z.object({
  width: z.number(),
  depth: z.number(),
  height: z.number(),
  cornerRadius: z.number(),
  headHeight: z.number(),
  neckGap: z.number(),
  faceScale: z.number(),
  color: z.string().regex(COLOUR),
  /**
   * The soft finish: how far the top edges are rounded over (mm; on the Pod, the front edge's bevel). It also gives the
   * screen its own printed frame. Set by a body's defaults. A design saved without it keeps the body it had: a
   * reprinted piece must still mate with the others.
   */
  edgeRadius: z.number().optional(),
});
export type ShellParams = z.infer<typeof ShellParamsSchema>;

export const PinAssignmentSchema = z.object({
  partId: z.enum(PART_IDS),
  partPin: z.string(),
  boardPin: z.string(),
  color: z.string().regex(COLOUR),
});
export type PinAssignment = z.infer<typeof PinAssignmentSchema>;

export const ProjectDocSchema = z.object({
  version: z.literal(1),
  prompt: z.string(),
  features: z.array(z.object({ id: z.enum(FEATURE_IDS), enabled: z.boolean(), notes: z.string().optional() })),
  unsupported: z.array(z.string()),
  parts: z.array(z.object({ partId: z.enum(PART_IDS), qty: z.number().int().positive(), role: z.string() })),
  shell: z.object({ styleId: z.enum(STYLE_IDS), params: ShellParamsSchema }),
  pins: z.array(PinAssignmentSchema),
  firmware: z.object({
    status: z.enum(["none", "not-compiled", "failed", "ok"]),
    files: z.record(z.string(), z.string()).default({}),
    log: z.string().optional(),
  }),
  guide: z.object({
    completed: z.array(z.string()),
    current: z.number().int().nonnegative(),
    /** Each ticked step's fingerprint when it was ticked (src/guide/progress.ts). Only changes what the guide shows. */
    stamps: z.record(z.string(), z.string()).optional(),
    /** Test-step answers, with a fingerprint of the test's wording when answered. */
    tests: z.record(z.string(), z.object({ answer: z.enum(["yes", "no"]), fp: z.string() })).optional(),
  }),
  /** Where the buyer shops (ISO country code, or "other"). Older saved projects have none; the store fills it in. */
  region: z.enum(COUNTRY_CODES).optional(),
  /** When an install from the app last succeeded. A design with it counts as built and is never upgraded. */
  installedAt: z.string().optional(),
  /** When the design was moved from an older screen to the 2.4-inch one (the Parts step says so). */
  screenUpgradedAt: z.string().optional(),
  /** Set when an unbuilt design saved before the power hub was moved to it on load (shown as a note on the Parts step). */
  powerUpgradedAt: z.string().optional(),
  /** When a design nobody had built or bought for was moved to the parts new bots are made from (the Parts step says so). */
  partsUpgradedAt: z.string().optional(),
  /**
   * How the parts are placed: "legacy" (the hand-written layout built bots have) or "zones" (the placer). Set once,
   * when the design is created or first loaded, and never changed. Older saved designs have none (see layoutOf).
   */
  layout: z.enum(["legacy", "zones"]).optional(),
  // The V1 fields, one schema file each under ./v1/. All are soft: a bad value is dropped and the design still loads
  // (one failed field would reject every saved design: see readSaved). No other persisted field is added in V1.
  template: soft(TemplateRefSchema),
  intake: soft(IntakeSchema),
  costs: soft(CostsSchema),
  sourcing: soft(SourcingSchema),
  substitutes: soft(SubstitutesSchema),
  printer: soft(PrinterProfileSchema),
  measured: soft(MeasuredSchema),
  behavior: soft(BehaviorSchema),
  sim: soft(SimSchema),
  commission: soft(CommissionSchema),
  /** What was asked for, apart from the settings that came out of it. */
  brief: soft(BriefSchema),
});
export type ProjectDoc = z.infer<typeof ProjectDocSchema>;
/** One line of the parts list. */
export type PartLine = ProjectDoc["parts"][number];

/** Neutral defaults; the style module (geometry/styles) supplies real defaults when a style is chosen. */
export const DEFAULT_SHELL_PARAMS: ShellParams = {
  width: 80,
  depth: 80,
  height: 42,
  cornerRadius: 10,
  headHeight: 52,
  neckGap: 17,
  faceScale: 1,
  color: "#f4efe6",
};

export function newProject(prompt: string): ProjectDoc {
  return {
    version: 1,
    prompt,
    features: [],
    unsupported: [],
    parts: [],
    shell: { styleId: "rounded-cube", params: { ...DEFAULT_SHELL_PARAMS } },
    pins: [],
    firmware: { status: "none", files: {} },
    guide: { completed: [], current: 0 },
    layout: "zones",
  };
}
