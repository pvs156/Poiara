/** What to ask for at a store's counter, one line a part: the first page of the shopping checklist. The facts are the ones in src/catalog/partSpecs.ts and parts.ts. Pure. */
import type { PartId } from "@/model/ids";
import { getPart } from "@/catalog/parts";
import type { PartLine, ProjectDoc } from "@/model/project";
import { quantityText, wiresNeeded } from "./need";

export type Counter = { maker: string; number: string; /** What may be bought in its place. */ swap: string; never: string; /** The maker's own page, for a store that has none. */ url?: string };

const COUNTER: Partial<Record<PartId, Counter>> = {
  "esp32s3-waveshare": { maker: "Waveshare", number: "ESP32-S3-DEV-KIT-N8R8-M (its page has several: the one ending in -M has its pins on)", swap: "ESP32-S3-DEV-KIT-N16R8-M. No other board.", never: "a name that doesn't end in -M; two USB ports", url: "https://www.waveshare.com/esp32-s3-dev-kit-n8r8.htm" },
  "ips-2.4-ili9341": { maker: "Waveshare", number: "2.4inch LCD Module, SKU 18366", swap: "None: the window and the holder are made for it.", never: "a touch screen; one without a cable; another chip than ILI9341", url: "https://www.waveshare.com/2.4inch-lcd-module.htm" },
  "button-adafruit-4431": { maker: "Adafruit", number: "4431 (a pack of five, one is used)", swap: "None: the holder is made for it.", never: "a loose button without its board", url: "https://www.adafruit.com/product/4431" },
  "cable-jst-ph3": { maker: "Adafruit", number: "3894", swap: "Any JST PH 2 mm cable with 3 wires, 20 cm, whose other end is three separate female plugs, with the same order of colours (black, red, white).", never: "one that ends in bare pins (male)", url: "https://www.adafruit.com/product/3894" },
  "buzzer-ps1240": { maker: "TDK", number: "PS1240P02BT (Adafruit 160, listed as PS1240)", swap: "Any passive piezo buzzer 12.2 mm across and 6.5 mm high, with two long legs.", never: "an active or a magnetic buzzer", url: "https://www.adafruit.com/product/160" },
  "wires-dupont-ff-20": { maker: "Any", number: "Dupont jumper wires, female to female, 20 cm", swap: "Any brand, any colours, any pack size with enough wires.", never: "one with a pin (male) at either end; shorter than 20 cm" },
  "screws-m2x8": { maker: "Any", number: "M2 × 8 mm self-tapping, Phillips, pan head", swap: "Any brand. 6 mm long is too short, 10 mm too long.", never: "machine screws, which need a nut" },
  "charger-usbc-5v": { maker: "Any", number: "USB-C phone charger, 5 V and 1 A or more", swap: "The one your phone came with.", never: "under 1 A at 5 V" },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function howMany(doc: Pick<ProjectDoc, "pins">, l: PartLine): string {
  const n = wiresNeeded(doc, l.partId);
  if (n) return `${n} wires: any pack with that many`;
  if (l.partId === "screws-m2x8") return `${l.qty - 2}, and 2 spare: a bag of ${Math.ceil((l.qty + 6) / 10) * 10} or more`;
  return quantityText(doc, l);
}

/** Empty for a design with the older parts: their checklist has only the sections. */
export function counterTable(doc: Pick<ProjectDoc, "pins" | "parts">): string {
  const rows = doc.parts.flatMap((l) => (COUNTER[l.partId] ? [{ l, c: COUNTER[l.partId]! }] : []));
  if (rows.length < doc.parts.length / 2) return "";
  return `<h2>To show in a store</h2>
<p>Few stores have the first parts on the shelf. If yours doesn't, order them: the part number links to its maker, or a shop that sells it.</p>
<table><thead><tr><th></th><th>How many</th><th>What</th><th>Maker</th><th>Part number</th><th>May be swapped for</th><th>Not</th></tr></thead><tbody>${doc.parts
    .map((l) => {
      const c = COUNTER[l.partId];
      return `<tr><td>☐</td><td>${esc(howMany(doc, l))}</td><td><b>${esc(getPart(l.partId).name)}</b></td>${c ? `<td>${esc(c.maker)}</td><td>${c.url ? `<a href="${esc(c.url)}">${esc(c.number)}</a>` : esc(c.number)}</td><td>${esc(c.swap)}</td><td>${esc(c.never)}</td>` : `<td colspan="4">See its section below.</td>`}</tr>`;
    })
    .join("")}<tr><td>☐</td><td>1</td><td><b>USB-C data cable</b></td><td>Any</td><td>USB-C at one end; the other end fits your computer and your charger</td><td>One you have, if it has carried files before.</td><td>a charge-only cable</td></tr></tbody></table>`;
}
