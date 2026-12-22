/** Stream C filled in: the intake card on the empty state and a requirements check. */
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { mark } from "./mark";

export const ext: StreamExt = { slots: { "empty.main": mark("c:empty.main"), "parts.top": mark("c:parts.top") } };
export const pack: PackContributor = { files: () => [] };
export const checks: CheckProvider[] = [
  ({ doc }) => [{ id: "c.requirements", group: "requirements", label: "Requirements", status: doc.intake?.confirmedAt ? "pass" : "unknown", detail: doc.intake?.confirmedAt ? "You confirmed what the bot must do." : "Not confirmed yet." }],
];
