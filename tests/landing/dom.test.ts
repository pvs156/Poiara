import { expect, it } from "vitest";
import { html } from "@/landing/dom";

it("escapes whatever a person typed, and keeps markup it made itself", () => {
  const typed = `<img src=x onerror="alert(1)">&'`;
  expect(html`<b title="${typed}">${typed}</b>`.text).toBe("<b title=\"&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;\">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;</b>");
  expect(html`${[html`<i>a</i>`, html`<i>${1}</i>`]}`.text).toBe("<i>a</i><i>1</i>");
});
