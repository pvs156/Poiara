// @vitest-environment jsdom
/** An install without a voice key says why: today's limit, or no connection. */
import { afterEach, expect, it } from "vitest";
import { InstallOutcome } from "@/ui/robots/InstallParts";
import { START } from "@/ui/robots/installing";
import { mount, type Mounted } from "../v1/_kit/render";

let m: Mounted | null = null;
afterEach(async () => void (await m?.unmount()));

it.each([
  [true, /today's limit for new voice keys.*Install again tomorrow/],
  [false, /install again while you're online/],
])("limit reached: %s", async (keyLimit, says) => {
  const result = { device: "none", keyLimit, mac: null, settings: { name: "Bot" }, firmwareVersion: "1", checked: true, backup: null };
  m = await mount(<InstallOutcome install={{ state: { ...START, phase: "done", needsKey: true, result: result as never }, ask: async () => {} }} done="Done." />);
  expect(m.host.textContent).toMatch(says);
});
