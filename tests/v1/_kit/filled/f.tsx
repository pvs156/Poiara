/** Stream F filled in: the Check tab, the report in the pack, and checks, one of which blocks every design. */
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";

export const ext: StreamExt = {
  tabs: {
    check: function CheckTab({ onGo }) {
      return (
        <div data-filled="f:check">
          <button onClick={() => onGo("parts")}>Go to Parts</button>
        </div>
      );
    },
  },
};
export const pack: PackContributor = { files: (ctx) => [{ path: "FEASIBILITY.txt", data: ctx.checks.map((c) => `${c.status}: ${c.label}`).join("\n") }] };
export const checks: CheckProvider[] = [
  ({ fitIssues }) => [{ id: "f.fit", group: "fit", label: "Parts fit the body", status: fitIssues.length ? "fail" : "pass", detail: fitIssues.length ? fitIssues[0] : "Every part has room, from datasheet figures.", blocks: fitIssues.length > 0 }],
  () => [{ id: "f.power", group: "power", label: "Power", status: "fail", detail: "The parts can draw more than the supply gives, from datasheet figures.", blocks: true, fix: { label: "Open Parts", tab: "parts" } }],
];
