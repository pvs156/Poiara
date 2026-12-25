/** The printable shopping checklist: one self-contained HTML page. Pure. Owner: stream D2. */
import { extrasFor } from "@/catalog/extras";
import { getPart } from "@/catalog/parts";
import { buyLinks } from "@/catalog/regions";
import { SUBSTITUTES, partWord } from "@/catalog/substitutes";
import { matchInventory } from "@/inventory/match";
import type { OwnedItem } from "@/inventory/types";
import type { PartLine, ProjectDoc } from "@/model/project";
import { buildRevisionOf } from "@/model/v1/revision";
import { acquiredQty } from "@/model/v1/sourcing";
import { counterTable } from "./counter";
import { changeText, purchaseChanges } from "./changes";
import { partDrawing } from "./drawing";
import { quantityText, specFor } from "./need";
import { SOLDER_TEXT } from "./solder";
import { STATUS_LABEL, failedTexts, statusOf } from "./status";

export type ChecklistInput = { doc: ProjectDoc; designName: string; createdAt: string; timeZone?: string; inventory: OwnedItem[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const list = (items: string[]) => `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

/** "21 December 2026", on the builder's own calendar when the time zone is known. */
function dateText(iso: string, timeZone?: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const format = (tz: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: tz }).format(at);
  try {
    return format(timeZone ?? "UTC");
  } catch {
    return format("UTC");
  }
}

function partSection(l: PartLine, { doc, inventory }: ChecklistInput): string {
  const part = getPart(l.partId);
  const spec = specFor(doc, l.partId);
  const line = doc.sourcing?.lines[l.partId];
  const status = statusOf(doc.sourcing, l.partId);
  const match = matchInventory(doc.parts, inventory).find((m) => m.partId === l.partId);
  const owned = match?.toBuy === 0;
  const bought = status === "ordered" || status === "received" || status === "verified";
  const failed = status === "mismatch" ? line?.failedChecks : doc.sourcing?.replacing?.[l.partId];
  const failures = failedTexts(l.partId, failed, spec);
  const statusText = status === "needed" ? (owned ? "You already have this" : STATUS_LABEL.needed) : `${STATUS_LABEL[status]} (${line!.qty})`;
  // The inventory match knows nothing about orders: what was ordered is not to be bought again.
  const left = match ? Math.max(0, match.toBuy - acquiredQty(doc.sourcing, l.partId)) : 0;
  const need = `Need ${quantityText(doc, l)}${match && match.reuse > 0 && !owned ? `, you have ${match.reuse}${left ? `, buy ${left}` : ""}` : ""}`;
  const links = buyLinks(part, doc.region ?? "US").map((x) => `<a href="${esc(x.url)}">${esc(x.label)}</a>`).join(" · ");
  const solder = spec ? `<p><b>${esc(SOLDER_TEXT[spec.solder].badge)}.</b> ${esc(SOLDER_TEXT[spec.solder].note)}</p>` : "";
  const swap = doc.substitutes?.find((s) => s.to === l.partId);
  const label = swap && SUBSTITUTES.find((s) => s.from === swap.from && s.to === swap.to)?.label;
  return `<section data-part="${l.partId}">
<h2><label><input type="checkbox"${bought || (status === "needed" && owned) ? " checked" : ""}> ${esc(part.name)}</label></h2>
<p class="line"><b>${esc(need)}</b> · Status: ${esc(statusText)}</p>
${swap ? `<p><b>Chosen in place of the ${esc(partWord(swap.from))}.${label ? ` ${esc(label)}` : ""}</b></p>` : ""}
${failures.length ? `<div class="bad" data-failed><b>${status === "mismatch" ? "The one you received does not match" : "The last one did not match. The next one must pass this"}:</b>${list(failures)}</div>` : ""}
<div class="cols"><div>
${spec ? `<h3>Must match</h3>${list(spec.mustMatch)}<h3>Don't buy it if</h3>${list(spec.rejectIf)}${solder}` : ""}
<p>Search (not an approved listing): ${links}</p>
</div><div class="pic">${partDrawing(l.partId)}</div></div>
${spec ? `<h3>When it arrives</h3><ul class="checks">${spec.checks.map((c) => `<li><label><input type="checkbox"${status === "verified" ? " checked" : ""}> ${esc(c.text)}</label></li>`).join("")}</ul>` : ""}
</section>`;
}

export function shoppingChecklistHtml(input: ChecklistInput): string {
  const { doc, designName, createdAt, timeZone, inventory } = input;
  const changes = purchaseChanges(doc, inventory);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Shopping checklist: ${esc(designName)}</title>
<style>
body{font-family:system-ui,sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#1f1b16;line-height:1.45}
h1{margin:0}h2{font-size:1.1rem;margin:0}h3{font-size:.85rem;margin:10px 0 2px}ul{margin:2px 0 8px;padding-left:20px}p{margin:6px 0}
section{page-break-inside:avoid;break-inside:avoid;border-top:1px solid #e4ddd0;padding:14px 0}
input{width:16px;height:16px;vertical-align:-2px}.checks{list-style:none;padding:0}.meta,.line{color:#6b645a}a{color:#c2502b}
.cols{display:flex;gap:20px;align-items:flex-start}.cols>div:first-child{flex:1}.pic svg{max-width:100%;height:auto;display:block}
table{border-collapse:collapse;font-size:.88rem;margin:8px 0 24px}td,th{border:1px solid #d8d0c2;padding:5px 7px;text-align:left;vertical-align:top}tr{break-inside:avoid}
.bad{background:#fdecec;color:#9b2c2c;padding:8px 12px;border-radius:8px}
@media (max-width:640px){.cols{flex-direction:column}}
@media print{body{margin:0;font-size:12px}a{color:inherit}.pic svg{width:220px}}
</style></head><body>
<h1>Shopping checklist: ${esc(designName)}</h1>
<p class="meta">Made on ${esc(dateText(createdAt, timeZone))} · Design version ${buildRevisionOf(doc)}</p>
<p>This list belongs to that design version. If you change the design, download it again. The sizes are nominal and the links are searches: compare each listing with the points below before you buy.</p>
${changes.length ? `<div class="bad" data-changes><b>The design changed after you bought these:</b><ul>${changes.map((c) => `<li>${esc(getPart(c.partId).name)}. ${esc(changeText(c).title)}. ${esc(changeText(c).detail)}</li>`).join("")}</ul></div>` : ""}
${counterTable(doc)}
${doc.parts.map((l) => partSection(l, input)).join("\n")}
<section data-extras>
<h2>Tools and supplies</h2>
<ul class="checks">${extrasFor(doc).map((x) => `<li><label><input type="checkbox"${doc.costs?.haveExtras?.includes(x.id) ? " checked" : ""}> <b>${esc(x.name)}.</b> ${esc(x.why)}</label></li>`).join("")}</ul>
</section>
</body></html>`;
}

/** "desk-clock-shopping-checklist.html" */
export function checklistName(designName: string): string {
  const slug = designName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${slug || "poiara"}-shopping-checklist.html`;
}
