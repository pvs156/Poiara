// @vitest-environment jsdom
/** A browser without 3D graphics: the robot's side says so instead of staying empty. (jsdom has none.) */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/geometry/client", () => ({ buildInWorker: () => new Promise(() => {}), openInWorker: () => new Promise(() => {}) }));

import { RobotStage } from "@/ui/make/RobotStage";
import { designWith } from "../v1/_kit/docs";
import { mount, type Mounted } from "../v1/_kit/render";
import { openDesign, openNothing } from "../v1/_kit/screens";

const NONE = "The picture needs a browser with 3D graphics. Everything else works without it.";
let m: Mounted | null = null;
beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
afterEach(async () => {
  await m?.unmount();
  m = null;
  vi.unstubAllGlobals();
});
const said = () => m!.host.textContent!.split(NONE).length - 1;

it("with a robot", async () => {
  openDesign(designWith(["clock", "face"], "rounded-cube", "a desk robot"));
  m = await mount(<RobotStage covered={false} />);
  expect(said()).toBe(1);
});
it("before there is one", async () => {
  openNothing();
  m = await mount(<RobotStage covered={false} />);
  expect(said()).toBe(1);
  expect(m.host.textContent).not.toContain("Your robot is made here.");
});
