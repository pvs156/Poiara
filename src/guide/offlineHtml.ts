import type { ProjectDoc } from "@/model/project";
import type { GuideStep } from "./steps";
import { testsFor } from "./troubleshoot";
import { READINESS_COPY, type Readiness } from "@/model/readiness";
import { wiringSvg } from "@/derive/assignPins";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A printable, self-contained copy of the build guide. `stills` maps step id → PNG data URL. */
export function offlineGuideHtml(p: ProjectDoc, steps: GuideStep[], stills: Record<string, string>, readiness?: Readiness): string {
  const body = steps
    .map((s) => {
      const pic = stills[s.id]
        ? `<img src="${stills[s.id]}" alt="${esc(s.title)}">`
        : s.scene.highlightPins?.length
          ? `<div class="svg">${wiringSvg(p.parts.filter((x) => x.partId === "esp32s3-devkitc1" || x.partId === s.scene.highlightPins![0].partId), s.scene.highlightPins)}</div>`
          : "";
      const tests =
        s.action === "test"
          ? `<ol class="tests">${testsFor(p, steps)
              .map((t) => `<li><b>${esc(t.question)}</b> ☐ Yes ☐ No<ul>${t.onNo.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></li>`)
              .join("")}</ol>`
          : "";
      const buy = s.buy?.length
        ? `<ul class="buy">${s.buy.map((b) => `<li>${esc(b.name)}: ${b.links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join(" · ")}</li>`).join("")}</ul>`
        : "";
      const action = s.action === "flash" ? `<p class="note">Open Poiara in Chrome or Edge and press “Install to my bot”, or flash firmware/poiara.bin at address 0x0 with esptool.</p>` : "";
      return `<section><h2><span>${s.section}</span>${esc(s.title)}</h2>${pic}<ol>${s.instructions.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>${
        s.warning ? `<p class="warn">⚠ ${esc(s.warning)}</p>` : ""
      }<p class="needs"><b>You'll need:</b> ${s.needs.map(esc).join(" · ")}</p>${buy}${action}${tests}</section>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Poiara build guide</title>
<style>
body{font-family:system-ui,sans-serif;max-width:820px;margin:32px auto;padding:0 20px;color:#1f1b16;line-height:1.5}
h1{margin:0}section{page-break-inside:avoid;border-top:1px solid #e4ddd0;padding:18px 0}
h2 span{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#c2502b;color:#fff;margin-right:10px;font-size:.9rem}
img{max-width:100%;border-radius:10px;border:1px solid #e4ddd0}.svg svg{max-width:100%;height:auto}
.warn{background:#fdecec;color:#9b2c2c;padding:8px 12px;border-radius:8px}.needs{color:#6b645a}.note{background:#f3e7df;padding:8px 12px;border-radius:8px}
.ready{background:#f3e7df;padding:8px 12px;border-radius:8px;font-weight:600}.ready-invalid{background:#fdecec;color:#9b2c2c}.ready-tested{background:#e6f4ec;color:#2f855a}
@media print{body{margin:0}}
</style></head><body>
<h1>Poiara build guide</h1>${readiness ? `<p class="ready ready-${readiness}" role="note">${esc(READINESS_COPY[readiness])}</p>` : ""}<p>${esc(p.prompt)}</p>
${body}
</body></html>`;
}
