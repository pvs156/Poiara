// @vitest-environment jsdom
/** /make says once, in a sentence that is read out, that a project was kept but can't be opened. */
import { afterEach, expect, it } from "vitest";
import { MissingProject } from "@/landing/MissingProject";
import { useMissing } from "@/landing/start";
import { keptText, useKept } from "@/stores/keep";
import { change, click, mount, type Mounted } from "../v1/_kit/render";

let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
  useKept.setState({ text: null });
  useMissing.setState({ id: null });
});
const said = () => m!.host.querySelector("[role=status]")!.textContent;

it("shows it until it is dismissed, after the link's own message", async () => {
  m = await mount(<MissingProject />);
  expect(said()).toBe("");
  await change(() => useKept.setState({ text: keptText(2) }));
  expect(said()).toBe("2 of your projects can't be opened here. They are kept in this browser.");
  await change(() => useMissing.setState({ id: "elsewhere" }));
  expect(said()).toBe("That project isn't in this browser.");
  await click(m.host.querySelector("[aria-label=Dismiss]"));
  expect(said()).toBe(keptText(2));
  await click(m.host.querySelector("[aria-label=Dismiss]"));
  expect(said()).toBe("");
  expect(m.host.querySelector("button")).toBeNull();
});
