/** Stream E filled in: print files in the pack, a printer section in the workshop, and a bed check. */
import type { StreamExt } from "@/ui/ext/types";
import type { PackContributor } from "@/export/contrib/types";
import type { CheckProvider } from "@/feasibility/types";
import { mark } from "./mark";

export const ext: StreamExt = {
  slots: {
    "export.packList": function PackLine() {
      return <li data-filled="e:packList">2 print plates</li>;
    },
    "export.bottom": mark("e:export.bottom"),
    "workshop.section": function Printer() {
      return <section data-filled="e:workshop">My printer</section>;
    },
  },
};
export const pack: PackContributor = {
  files: async (ctx) => [
    { path: "print/PRINT-SETTINGS.txt", data: `Print settings for ${ctx.pieces.length} pieces on your printer\n` },
    { path: "print/plate-2.3mf", data: new Uint8Array([80, 75, 3, 4]) },
    { path: "print/coupons/screen.stl", data: new Uint8Array(84) },
  ],
};
export const checks: CheckProvider[] = [
  ({ pieces }) => [{ id: "e.bed", group: "printer", label: "Fits the print bed", status: pieces ? "pass" : "unknown", detail: pieces ? "Every piece fits a 220 mm bed." : "The model is not built yet." }],
];
