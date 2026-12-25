/**
 * Stream E's files in the build pack: everything in print/ (the paths it may write are in ./run.ts). They replace the
 * core print files: the pieces are turned the way they print and laid out for the design's printer. Owner: stream E.
 */
import { isKit } from "@/geometry/kit/layout";
import { buildCouponsInWorker } from "@/geometry/client";
import type { CouponId } from "@/geometry/coupons";
import type { ProjectDoc } from "@/model/project";
import { couponFiles } from "@/print/coupons";
import { orient, turnFor } from "@/print/orient";
import { printPrep } from "@/print/prep";
import { settingsText } from "@/print/settingsText";
import { printShopHtml } from "@/print/shopSheet";
import { readStl, writeStl } from "@/print/stl";
import { threeMf } from "@/print/threeMf";
import type { PackContributor, PackFile } from "./types";

/** The fit-test pieces. Without them the rest of the pack is still good, so a failed cut is said in the text, not thrown. */
async function coupons(doc: ProjectDoc): Promise<{ files: PackFile[]; ids: CouponId[] | "failed" | null }> {
  if (typeof Worker === "undefined") return { files: [], ids: null }; // outside a browser there is no CAD worker
  try {
    const built = await buildCouponsInWorker(doc);
    return { files: couponFiles(doc.shell.styleId, built, isKit(doc.parts)).map((f) => ({ path: `print/coupons/${f.name}`, data: f.data })), ids: built.map((c) => c.id) };
  } catch {
    return { files: [], ids: "failed" };
  }
}

export const pack: PackContributor = {
  files: async ({ doc, pieces, designName, pictures }) => {
    const { styleId } = doc.shell;
    const out: PackFile[] = [];
    const meshes: Record<string, Float32Array> = {};
    for (const piece of pieces) {
      const turn = turnFor(styleId, piece.name, isKit(doc.parts));
      // The STL keeps the CAD's fine triangles; the 3MF, whose triangles are text, takes the lighter mesh, as it always has.
      const fine = readStl(piece.stl);
      out.push({ path: `print/${piece.name}.stl`, data: writeStl(orient(fine.length ? fine : piece.mesh.positions, turn).positions, piece.name) });
      meshes[piece.name] = orient(piece.mesh.positions, turn).positions;
    }
    const prep = printPrep(doc, pieces.map((p) => ({ name: p.name, positions: p.mesh.positions, volume: p.volume })));
    const { bed } = prep.printer;
    out.push({ path: "print/poiara.3mf", data: await threeMf(prep.plates, meshes, bed) });
    if (prep.plates.length > 1) for (const [i, plate] of prep.plates.entries()) out.push({ path: `print/plate-${i + 1}.3mf`, data: await threeMf([plate], meshes, bed) });
    const fit = await coupons(doc);
    out.push(...fit.files, { path: "print/PRINT-SETTINGS.txt", data: settingsText(doc, prep, fit.ids) }, { path: "print/PRINT-SHOP.html", data: printShopHtml({ doc, prep, designName, coupons: Array.isArray(fit.ids) ? fit.ids : [], pictures: pictures ?? {} }) });
    return out;
  },
};
