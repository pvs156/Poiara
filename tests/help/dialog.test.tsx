// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProject } from "@/model/store";
import { revisionOf } from "@/model/v1/revision";
import { HelpButton } from "@/ui/help/Help";
import { designWith } from "../v1/_kit/docs";
import { click, mount, type Mounted } from "../v1/_kit/render";

const doc = designWith(["clock", "nod"], "pod", "a very private idea");
let page: Mounted | undefined;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  useProject.getState().replace(doc);
});
afterEach(async () => {
  await page?.unmount();
  vi.unstubAllGlobals();
});

describe("Help", () => {
  it("shows the whole request, says it is public, and links to exactly that text", async () => {
    page = await mount(<HelpButton />);
    await click(page.host.querySelector("button"));
    const dialog = document.querySelector("dialog")!;
    const shown = dialog.querySelector("[data-testid=help-request]")!.textContent!;
    const link = [...dialog.querySelectorAll("a")].find((a) => a.href.includes("/issues/new"))!;
    expect(new URL(link.href).searchParams.get("body")).toBe(shown);
    expect(shown).toContain(revisionOf(useProject.getState().project));
    expect(dialog.textContent).toMatch(/public/i);
    expect(link.href + dialog.textContent).not.toContain("private idea");
  });
  it("has self-help answers above the request", async () => {
    page = await mount(<HelpButton />);
    await click(page.host.querySelector("button"));
    const dialog = document.querySelector("dialog")!;
    const first = dialog.querySelector("details")!;
    first.open = true;
    await page.rerender(<HelpButton />);
    expect(dialog.querySelector("details")).toBe(first);
    expect(first.compareDocumentPosition(dialog.querySelector("[data-testid=help-request]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
