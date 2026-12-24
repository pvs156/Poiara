/** Small helpers for the parts of the landing page that are written by hand instead of by React. */

/** Text that is markup already. Only `html` makes one, so anything a person typed is always escaped. */
export class Html {
  constructor(readonly text: string) {}
}
const ESCAPED: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
type Value = string | number | Html | Html[];
const textOf = (v: Value): string => (Array.isArray(v) ? v.map((x) => x.text).join("") : v instanceof Html ? v.text : String(v).replace(/[&<>"']/g, (c) => ESCAPED[c]));

/** html`<b>${typed}</b>`: every value is escaped unless it is markup itself. */
export function html(parts: TemplateStringsArray, ...values: Value[]): Html {
  return new Html(parts.reduce((out, p, i) => out + p + (i < values.length ? textOf(values[i]) : ""), ""));
}

/** The one element the page always has. */
export function one<T extends Element = HTMLElement>(selector: string, inside: ParentNode): T {
  const e = inside.querySelector<T>(selector);
  if (!e) throw new Error(`the landing page has no ${selector}`);
  return e;
}
