/** print/PRINT-SHOP.html: the whole order for a print shop on one page, for someone who has never ordered a print. Pure. */
import type { CouponId } from "@/geometry/coupons";
import { STYLES } from "@/geometry/styles";
import { colourName } from "@/model/plastics";
import type { ProjectDoc } from "@/model/project";
import { sliceSettings, formatGrams } from "./estimate";
import { formatSize, type Prep } from "./prep";
import { supportText } from "./settingsText";

type Input = { doc: Pick<ProjectDoc, "shell" | "parts">; prep: Prep; designName: string; coupons: CouponId[]; pictures: Record<string, string> };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** These fit-test pieces are whole pieces of the bot: once printed, they need not be printed again. */
const WHOLE = ["board-clamp", "screen-clamp", "button-holder"];

export function printShopHtml({ doc, prep, designName, coupons, pictures }: Input): string {
  const { color } = doc.shell.params;
  const s = sliceSettings(prep.printer);
  const dot = (hex: string) => `<i style="background:${esc(hex)}"></i>`;
  const main = `${dot(color)}${esc(colourName(color))} (${esc(color)}, or the closest you have)`;
  const early = coupons.filter((c) => WHOLE.includes(c));
  const pod = !STYLES[doc.shell.styleId].nods;
  const needs = (name: string) => (pod ? name === "body" || name === "button-holder" : name === "body" || name === "head");
  const row = (p: Prep["pieces"][number]) => `<tr><td>${pictures[p.name] ? `<img src="${esc(pictures[p.name])}" alt="">` : ""}</td><td><b>${p.name}.stl</b>${early.includes(p.name as CouponId) ? "<br>Already in order 1: leave it out here if that one fitted" : ""}</td><td>1</td><td>${formatSize(p.size)}</td><td>${p.name === "frame" ? `${dot("#1d1f24")}black` : main}</td><td>${needs(p.name) ? "yes" : "no"}</td><td>${formatGrams(p.estimate.grams)}</td></tr>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Print order: ${esc(designName)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:900px;margin:32px auto;padding:0 20px;color:#1f1b16;line-height:1.45}h1{margin:0}h2{font-size:1.1rem;margin:22px 0 6px}table{border-collapse:collapse;width:100%;font-size:.92rem}td,th{border:1px solid #d8d0c2;padding:6px 8px;text-align:left;vertical-align:middle}img{width:120px;display:block}i{display:inline-block;width:12px;height:12px;border-radius:50%;border:1px solid #0003;margin-right:6px;vertical-align:-1px}tr{break-inside:avoid}@media print{body{margin:0;font-size:12px}img{width:90px}}</style></head><body>
<h1>Print order: ${esc(designName)}</h1>
<p>Plastic parts of a small desk robot, for FDM (filament) printing. The files are in millimetres.</p>
<h2>Settings for every piece</h2>
<ul><li>Material: ${prep.printer.material}. PETG is fine too.</li><li>Layers ${s.layerMm} mm, ${s.walls} walls, ${s.infillPercent} % infill, 0.4 mm nozzle.</li>
<li>Print at 100 % size. The files already lie the right way up: please don't turn or scale them.</li>
<li>Supports: ${esc(supportText(doc))}</li>
${pod ? "<li>The feet and the slopes of 45° inside print without supports. The small ring in a lower corner of the front is part of the design.</li>\n" : ""}<li>Please take the supports out, and keep the small screw holes open. Don't glue, sand or paint anything.</li>
<li>You may change the brand of plastic, the brim and the speeds. Please ask before you change anything else.</li></ul>
${coupons.length ? `<h2>Order 1: small fit-test pieces, first and on their own</h2><p>One of each file in the folder <b>print/coupons</b>, any colour (${early.length ? `but ${early.map((c) => `${c}.stl`).join(", ")} in the colour below: they are kept` : "they are thrown away"}):</p><ul>${coupons.map((c) => `<li>${c}.stl${c === "screen-mount" && pod ? ": with supports, like the body" : needs(c) ? ": with supports" : ""}</li>`).join("")}</ul><p>The electronics are tried in these before the large pieces are printed.</p>` : ""}
<h2>Order ${coupons.length ? "2: the robot, once the test pieces fit" : ""}</h2>
<table><thead><tr><th>Piece</th><th>File, in the folder print</th><th>How many</th><th>Size</th><th>Colour</th><th>Supports</th><th>Plastic</th></tr></thead><tbody>${prep.pieces.map(row).join("")}</tbody></table>
<p>In all ${formatGrams(prep.total.grams)}, without supports. That is an estimate: your slicer's number is the real one. Use the STL files, or the plate files (plate-1.3mf and so on), not both.${early.length ? " The plate files hold every piece: use the STL files to leave out what order 1 had." : ""}</p>
<h2>When you pick it up</h2>
<ul><li>Count the pieces against the table.</li><li>Look through the screen window: nothing should be left in it.</li><li>No piece should be cracked, or bent at its corners.</li></ul>
<p>Nobody at Poiara has printed this design.</p>
</body></html>`;
}
