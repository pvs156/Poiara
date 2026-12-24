/** "Every part and wire": the parts list, with each wire drawn to the pin it really uses. Browser only. */
import { html, one, type Html } from "./dom";
import { count, HUB, type Sheet } from "./words";

const money = (n: number) => `$${n.toFixed(2)}`;
const wide = () => innerWidth > 860;

function markup(sheet: Sheet, sentence: string): Html {
  const wired = sheet.rows.filter((r) => r.wires.length && r.id !== HUB);
  const hub = sheet.rows.find((r) => r.id === HUB);
  const signals = wired.flatMap((r) => r.wires.filter((w) => w.to.startsWith("GPIO")).map((w) => ({ ...w, id: r.id })));
  const { power, problems } = sheet;
  const checks: [string, string][] = [
    [power.ok ? "Enough power" : "Not enough power", `It draws up to ${Math.round(power.peakMa).toLocaleString("en-US")} mA. The supply is planned for ${power.budgetMa.toLocaleString("en-US")}.`],
    ["Every wire placed", `${sheet.wires} wires, and no two parts share a signal pin. ${problems ? `${problems} to look at.` : "No clashes found."}`],
    ["Software included", "Install it over USB from Chrome or Edge. Nothing else to set up."],
  ];
  return html`<button class="lp-close" aria-label="Close"></button>
    <div class="lp-top">
      <h2>${count(sheet.rows.length)} parts, about $${Math.round(sheet.total)}.</h2>
      <p>Worked out from “<span class="lp-quote">${sentence}</span>”.<span class="lp-far"> Point at a part to follow its wires.</span></p>
    </div>
    <div class="lp-sheet">
      <svg class="lp-wires" aria-hidden="true"></svg>
      <ul class="lp-list">
        ${sheet.rows.map((r) => html`<li data-id="${r.id}" ${r.wires.length ? html`tabindex="0"` : ""}><b>${r.name}</b><span>${r.exact}</span><em>${r.wires.length ? `${r.wires.length} wires` : ""}</em><i>${money(r.price)}</i></li>`)}
        <li class="lp-sum"><b>Total</b><span>US prices, before shipping and plastic</span><em></em><i>${money(sheet.total)}</i></li>
      </ul>
      <div class="lp-boards" aria-hidden="true">
        <div class="lp-chip">
          <strong>Brain</strong>
          <ul>
            ${signals.map((w) => html`<li data-pin="${w.to}" data-id="${w.id}">${w.to.replace("GPIO", "Pin ")}<span>${w.pin.replace("+", "Signal")}</span></li>`)}
            ${(hub?.wires ?? []).map((w) => html`<li data-pin="${w.to}" data-id="${HUB}">${w.to}</li>`)}
          </ul>
        </div>
        <div class="lp-hub">
          <strong>${hub ? "Power board" : "Its power pins"}</strong>
          <ul>
            ${["5V", "3V3", "GND"].filter((x) => hub || wired.some((r) => r.wires.some((w) => w.to === x))).map((x) => html`<li data-pin="${x}">${x === "GND" ? "Ground" : x}</li>`)}
          </ul>
        </div>
      </div>
    </div>
    <div class="lp-checks">${checks.map(([a, b]) => html`<div><h3>${a}</h3><p>${b}</p></div>`)}</div>`;
}

export function sheetDialog(dialog: HTMLDialogElement, signal: AbortSignal) {
  let sheet: Sheet | null = null;

  /** Every wire, from its row to its pin. */
  function draw() {
    if (!dialog.open || !sheet) return;
    const box = one(".lp-sheet", dialog);
    const svg = one(".lp-wires", dialog);
    if (!wide()) return svg.replaceChildren();
    const o = box.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${o.width} ${o.height}`);
    const used: Record<string, number> = {};
    const board = sheet.rows.some((r) => r.id === HUB);
    const end = (to: string): [number, number] | null => {
      // Without a power board, those wires go to the brain's own power pins.
      const hub = to.startsWith("HUB-") || (!board && !to.startsWith("GPIO"));
      const pin = hub ? to.replace("HUB-", "").replace("_IN", "") : to;
      const r = box.querySelector(`${hub ? ".lp-hub" : ".lp-chip"} [data-pin="${pin}"]`)?.getBoundingClientRect();
      if (!r) return null;
      const key = `${hub} ${pin}`;
      used[key] = (used[key] ?? -1) + 1;
      return [r.left - o.left, r.top - o.top + (hub ? 7 + used[key] * 6 : r.height / 2)];
    };
    const paths: Html[] = [];
    for (const r of sheet.rows) {
      if (!r.wires.length || r.id === HUB) continue;
      const e = one(`.lp-list [data-id="${r.id}"]`, dialog).getBoundingClientRect();
      const n = r.wires.length;
      r.wires.forEach((w, i) => {
        const to = end(w.to);
        if (!to) return;
        const x = e.right - o.left + 14;
        const y = e.top - o.top + e.height / 2 + (i - (n - 1) / 2) * Math.min(6, (e.height - 12) / n);
        const b = (to[0] - x) * 0.5;
        paths.push(html`<path data-id="${r.id}" d="M${x} ${y}C${x + b} ${y},${to[0] - b} ${to[1]},${to[0]} ${to[1]}" stroke="${w.color}"/>`);
      });
    }
    sheet.rows.find((r) => r.id === HUB)?.wires.forEach((w, i) => {
      const a = box.querySelector(`.lp-hub [data-pin="${w.pin.replace(/_(OUT|IN)/, "")}"]`)?.getBoundingClientRect();
      const b = box.querySelector(`.lp-chip [data-pin="${w.to}"]`)?.getBoundingClientRect();
      if (!a || !b) return;
      const x = a.right - o.left;
      paths.push(html`<path data-id="${HUB}" d="M${x} ${a.top - o.top + a.height / 2}h${16 + i * 11}q10 0 10 -10V${b.top - o.top + b.height / 2 + 10}q0 -10 -10 -10H${x}" stroke="${w.color}"/>`);
    });
    svg.innerHTML = html`${paths}`.text;
  }
  const follow = (id: string) => {
    const on = !!sheet?.rows.find((r) => r.id === id)?.wires.length;
    dialog.querySelector(".lp-sheet")?.classList.toggle("lp-pick", on);
    for (const e of dialog.querySelectorAll<HTMLElement>("[data-id]")) e.classList.toggle("lp-lit", on && e.dataset.id === id);
  };
  const idAt = (t: EventTarget | null) => (t instanceof Element ? (t.closest<HTMLElement>("[data-id]")?.dataset.id ?? "") : "");
  dialog.addEventListener("pointerover", (e) => follow(idAt(e.target)), { signal });
  dialog.addEventListener("pointerleave", () => follow(""), { signal });
  dialog.addEventListener("focusin", (e) => follow(idAt(e.target)), { signal });
  dialog.addEventListener("focusout", () => follow(""), { signal });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog || (e.target instanceof Element && e.target.closest(".lp-close"))) dialog.close();
  }, { signal });
  addEventListener("resize", draw, { signal });

  return {
    open(next: Sheet, sentence: string) {
      sheet = next;
      dialog.innerHTML = markup(next, sentence).text;
      dialog.showModal();
      draw();
    },
  };
}
