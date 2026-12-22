/**
 * A requirements card while it is being filled in. It holds only what the person changed on the card; everything else
 * is read from the design, so hand edits made meanwhile are never undone. Kept on the chat message. Pure.
 */
import { z } from "zod";
import { FEATURE_IDS, STYLE_IDS } from "@/model/ids";
import { IntakeSchema } from "@/model/v1/intake";
import type { Intent } from "./intent";

export const IntakeDraftSchema = z.object({
  /** "offer": one line under a reply. "open": the card. "done": saved. "replaced": the person described it again. */
  stage: z.enum(["offer", "open", "done", "replaced"]),
  /** Why there is a card: the sentence could mean several things, nothing in it can be built, or a look over the design. */
  why: z.enum(["ambiguous", "unsupported", "fit"]),
  sentence: z.string().optional(),
  topic: z.string().optional(),
  /** The id of the picked choice. */
  choice: z.string().optional(),
  styleId: z.enum(STYLE_IDS).optional(),
  marks: z.partialRecord(z.enum(FEATURE_IDS), z.enum(["must", "nice", "out"])),
  answers: IntakeSchema.pick({ budgetUsd: true, skill: true, tools: true, ownsParts: true, printerAccess: true, wifi: true, canSolder: true }),
  /** Only on a card that comes before the parts: what will be left out. */
  unsupported: z.array(z.string()).optional(),
});
export type IntakeDraft = z.infer<typeof IntakeDraftSchema>;
export type Mark = "must" | "nice" | "out";

/** A card over the design as it is. */
export const openDraft = (stage: IntakeDraft["stage"] = "open"): IntakeDraft => ({ stage, why: "fit", marks: {}, answers: {} });

/** The first message can't be built as it is: the card that comes before any parts. */
export function gatedDraft(intent: Intent, sentence: string): IntakeDraft {
  return {
    stage: "open",
    why: intent.ambiguity ? "ambiguous" : "unsupported",
    sentence,
    ...(intent.ambiguity ? { topic: intent.ambiguity.topic } : {}),
    styleId: intent.styleId,
    marks: {},
    answers: intent.answers,
    unsupported: intent.unsupported,
  };
}
