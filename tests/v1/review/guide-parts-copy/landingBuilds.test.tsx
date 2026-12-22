// @vitest-environment jsdom
/** The landing page claims no build: none is recorded anywhere in the product. */
import { it, expect } from "vitest";
import { Sections } from "@/landing/Sections";
import { mount } from "../../_kit/render";

it("the landing page does not say that builds are under way", async () => {
  const m = await mount(<Sections />);
  const card = m.host.querySelector("#makes")!.textContent!;
  expect(card).not.toMatch(/happening|under way|in progress/i);
  expect(card).toMatch(/no finished build to show yet/i);
  expect(m.host.querySelector('#makes a[href="#kit"]')).not.toBeNull();
  await m.unmount();
});
