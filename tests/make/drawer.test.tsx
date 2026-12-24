// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { Drawer } from "@/ui/workspace/Drawer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button id="more" onClick={() => setOpen(true)}>More</button>
      {open && (
        <Drawer id="d" title="Summary" onClose={() => setOpen(false)}>
          <button id="in">In</button>
          <textarea />
          <dialog><button id="deep">Deep</button></dialog>
        </Drawer>
      )}
    </>
  );
}
beforeEach(async () => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<Page />));
  host.querySelector<HTMLElement>("#more")!.focus();
  await act(async () => host.querySelector<HTMLElement>("#more")!.click());
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it("takes the focus to its title when it opens", () => expect(document.activeElement?.textContent).toBe("Summary"));
it("closes on Escape from anywhere in it, and gives the focus back", async () => {
  const input = host.querySelector<HTMLElement>("#in")!;
  input.focus();
  await act(async () => void input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(host.querySelector("aside")).toBeNull();
  expect(document.activeElement?.id).toBe("more");
});
it("gives the focus back from its Close button", async () => {
  const close = host.querySelector<HTMLElement>('[aria-label="Close Summary"]')!;
  close.focus();
  await act(async () => close.click());
  expect(document.activeElement?.id).toBe("more");
});
it.each(["textarea", "#deep"])("stays when Escape is meant for %s", async (at) => {
  await act(async () => void host.querySelector(at)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(host.querySelector("aside")).not.toBeNull();
});
