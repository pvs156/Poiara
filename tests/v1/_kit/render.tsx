/** Renders React into jsdom for the V1 component tests. Use with `// @vitest-environment jsdom` at the top of the test file. */
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

export type Mounted = { host: HTMLElement; rerender: (el: ReactElement) => Promise<void>; unmount: () => Promise<void> };

/** jsdom has no modal dialogs: enough of showModal/close for the components that use them. */
export function polyfillDialog() {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { __poly?: boolean };
  if (proto.__poly) return;
  proto.__poly = true;
  proto.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  proto.show = proto.showModal;
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

export async function mount(el: ReactElement): Promise<Mounted> {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  polyfillDialog();
  const host = document.createElement("div");
  document.body.appendChild(host);
  let root!: Root;
  await act(async () => {
    root = createRoot(host);
    root.render(el);
  });
  return {
    host,
    rerender: (next) => act(async () => root.render(next)),
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

/** Clicks an element inside act(), so state updates are flushed before the next assertion. */
export async function click(el: Element | null | undefined) {
  if (!el) throw new Error("nothing to click");
  await act(async () => {
    (el as HTMLElement).click();
  });
}

/** Runs something that changes a store, inside act(). */
export async function change(fn: () => void | Promise<void>) {
  await act(async () => {
    await fn();
  });
}

/** Silences console.error for a test that makes a component throw on purpose; returns what was logged. */
export function quietErrors(): { calls: unknown[][]; restore: () => void } {
  const before = console.error;
  const calls: unknown[][] = [];
  console.error = (...args: unknown[]) => void calls.push(args);
  return { calls, restore: () => (console.error = before) };
}
