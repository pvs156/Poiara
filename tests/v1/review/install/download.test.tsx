// @vitest-environment jsdom
/** "Download firmware" puts the same settings on a bot as Install does, so what stops the one stops the other. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";

/** The features of every design whose firmware folder was made. */
const made = vi.hoisted(() => [] as string[][]);
vi.mock("@/firmware/useFirmware", () => ({ useFirmware: () => ({ firmware: null, state: "ready" }), loadFirmware: async () => ({ images: [], source: {}, manifest: {} }) }));
vi.mock("@/export/buildPack", async (original) => ({ ...(await original<object>()), addFirmware: (_: unknown, p: ProjectDoc) => void made.push(p.features.map((f) => f.id)) }));

import { InstallPanel } from "@/ui/robots/InstallPanel";
import type { ProjectDoc } from "@/model/project";
import { mount, type Mounted } from "../../_kit/render";
import { openDesign } from "../../_kit/screens";
import { POD } from "../../i/fixtures";
import { button, setUp, tearDown } from "./_bench";

/** What an opened file can hold: every signal wire on the same pin. */
const BROKEN: ProjectDoc = { ...POD, pins: POD.pins.map((p) => (p.boardPin.startsWith("GPIO") ? { ...p, boardPin: "GPIO19" as const } : p)) };
let m: Mounted;
const link = () => [...m.host.querySelectorAll("a")].find((a) => a.textContent === "Download firmware")!;
const show = async (doc: ProjectDoc) => {
  openDesign(doc);
  m = await mount(<InstallPanel />);
};
const press = async () => {
  // Not .click(): the kit turns that off for links, so that no test downloads a file.
  await act(async () => void link().dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
};

beforeEach(async () => {
  made.length = 0;
  await setUp();
});
afterEach(async () => {
  await m.unmount();
  tearDown();
});

describe("Download firmware", () => {
  it("is off while a check stops the install, and the reason is shown", async () => {
    await show(BROKEN);
    expect(button(m.host, "Install to my bot").disabled).toBe(true);
    expect(m.host.querySelector('[aria-label="Before you install"]')).not.toBeNull();
    await press();
    expect(made).toEqual([]);
    expect(link().getAttribute("aria-disabled")).toBe("true");
    expect(link().closest("p")!.textContent).toContain("Off until the problems listed above are fixed.");
  });
  it("in a browser that can't install, the reason is shown there too", async () => {
    delete (navigator as unknown as { serial?: unknown }).serial;
    await show(BROKEN);
    expect(button(m.host, "Install to my bot")).toBeUndefined();
    await press();
    expect(made).toEqual([]);
    expect(m.host.querySelectorAll('[aria-label="Before you install"]')).toHaveLength(1);
  });
  it("works as before for a design nothing stops", async () => {
    await show(POD);
    await press();
    expect(made).toEqual([["clock", "face"]]);
    expect(link().hasAttribute("aria-disabled")).toBe(false);
  });
});
