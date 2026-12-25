import { isBoard } from "@/catalog/roles";
import { isKit } from "@/geometry/kit/layout";
import type { ProjectDoc } from "@/model/project";
import type { GuideStep } from "./steps";
import { testsFor } from "./troubleshoot";
import { READINESS_COPY, type Readiness } from "@/model/readiness";
import { wiringSvg } from "@/derive/assignPins";
import { operationsFor, wiredPins } from "@/commission/operations";
import { otherNeeds, toolsFor } from "@/commission/tools";
import { INSTALL_HELP } from "@/flash/help";
import { howToUse, whatItDoes } from "./does";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Goes with firmware/FLASH.txt in the build pack, which has the esptool command with every file and its address. */
const BY_HAND = " To install by hand instead, follow firmware/FLASH.txt in this build pack: it lists each file and the address it goes to.";

/** Under a picture that is not how the thing is held or lies. The bodies for the current parts only. */
const UNDER = (s: GuideStep, kit: boolean): string =>
  !kit ? "" : s.id === "kit" ? "A look inside, to see where the parts end up." : s.id === "print" ? "The finished look, not the way it lies in the printer." : s.id.startsWith("wire-") ? "Shown cut open, to see where the wires end up. You work from the open back." : s.id === "power-check" ? "Shown cut open. The screen first shows the name of its Wi-Fi: the eyes and the time come once it is on yours." : "";

/**
 * A printable, self-contained copy of the build guide. `stills` maps step id → PNG data URL. `withFirmware`: the pack
 * this copy goes into has the firmware folder's files.
 */
export function offlineGuideHtml(p: ProjectDoc, steps: GuideStep[], stills: Record<string, string>, readiness?: Readiness, withFirmware = false, site = "", name = ""): string {
  const body = steps
    .map((s, i) => {
      const pic = stills[s.id] ? `<img src="${stills[s.id]}" alt="${esc(s.title)}">${UNDER(s, isKit(p.parts)) ? `<p class="needs">${UNDER(s, isKit(p.parts))}</p>` : ""}` : "";
      // Drawn from the design, so it is there whether or not the step was ever opened in the browser.
      const pins = wiredPins(p, s);
      const drawing = pins.length
        ? `<div class="svg" role="img" aria-label="Wiring: ${esc(s.title)}">${wiringSvg(p.parts.filter((x) => isBoard(x.partId) || pins.some((w) => w.partId === x.partId)), pins, p.pins)}</div><p class="needs">Drawn in the order you plug the wires in. On a part itself the labels are in another order: go by their names.</p>`
        : "";
      const tools = toolsFor(s);
      const needs = otherNeeds(s);
      const tests =
        s.action === "test"
          ? `<ol class="tests">${testsFor(p, steps)
              .map((t) => `<li><b>${esc(t.question)}</b> ☐ Yes ☐ No<ul>${t.onNo.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></li>`)
              .join("")}</ol>`
          : "";
      const buy = s.buy?.length
        ? `<ul class="buy">${s.buy.map((b) => `<li>${esc(b.name)}: ${b.links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join(" · ")}</li>`).join("")}</ul>`
        : "";
      const action = s.action === "flash" ? `<p class="note">Open Poiara${site ? ` (<a href="${esc(site)}">${esc(site)}</a>)` : ""} in Chrome or Edge on a computer. If your design isn't there: press “Start from a ready design”, then “Open project file”, and choose project.poiara.json from this build pack. Press “Build it”, then “See all ${steps.length} steps in the build guide”, go to this step and press “Install to my bot”. If it doesn't connect: ${INSTALL_HELP}${withFirmware ? BY_HAND : ""}</p>` : "";
      return `<section><h2><span>${i + 1}</span>${esc(s.title)}</h2>${pic}${drawing}${action}<ol class="ops">${operationsFor(s).map((o) => `<li class="op">${esc(o.text)}</li>`).join("")}</ol>${
        s.warning ? `<p class="warn">⚠ ${esc(s.warning)}</p>` : ""
      }${needs.length ? `<p class="needs"><b>You'll need:</b> ${needs.map(esc).join(" · ")}</p>` : ""}${tools.length ? `<p class="needs"><b>Tools:</b> ${tools.map(esc).join(" · ")}</p>` : ""}${buy}${tests}</section>`;
    })
    .join("\n");
  const title = name || "Your robot";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}: build guide</title>
<style>
body{font-family:system-ui,sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#1f1b16;line-height:1.5}
h1{margin:0}section{page-break-inside:avoid;border-top:1px solid #e4ddd0;padding:18px 0}
h2 span{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#c2502b;color:#fff;margin-right:10px;font-size:.9rem}
img{max-width:100%;border-radius:10px;border:1px solid #e4ddd0}.svg svg{max-width:100%;height:auto}
.ops li{margin-bottom:6px;padding-left:4px}
.warn{background:#fdecec;color:#9b2c2c;padding:8px 12px;border-radius:8px}.needs{color:#6b645a}.note{background:#f3e7df;padding:8px 12px;border-radius:8px}
.ready{background:#f3e7df;padding:8px 12px;border-radius:8px;font-weight:600}.ready-invalid{background:#fdecec;color:#9b2c2c}.ready-tested{background:#e6f4ec;color:#2f855a}
@media print{body{margin:0}}
</style></head><body>
<h1>${esc(title)}</h1><p>Poiara build guide, ${steps.length} steps</p>${readiness ? `<p class="ready ready-${readiness}" role="note">${esc(READINESS_COPY[readiness])}</p>` : ""}<h3>What it does</h3><ul class="does">${whatItDoes(p).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
${body}
<section class="use"><h2>Using your robot</h2><ul class="ops">${howToUse(p).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>
</body></html>`;
}
