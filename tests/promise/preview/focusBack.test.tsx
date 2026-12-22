// @vitest-environment jsdom
/** The keyboard after a dialog closes, and after a reply button that goes away. */
import { afterEach, expect, it } from "vitest";
import { TopbarDialogButton } from "@/ui/ext/TopbarDialogButton";
import { ReplyButtons } from "@/ui/workspace/ReplyButtons";
import { click, mount, type Mounted } from "../../v1/_kit/render";
import { openDesign } from "../../v1/_kit/screens";
import { silentTv } from "./_doc";

let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
});
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};

it("closing a dialog gives the focus back to its button", async () => {
  m = await mount(<TopbarDialogButton label="Library" Dialog={() => <p>books</p>} />);
  const open = m.host.querySelector("button")!;
  open.focus();
  await click(open);
  const close = document.querySelector<HTMLElement>('dialog [aria-label="Close"]')!;
  close.focus();
  await click(close);
  expect(document.activeElement).toBe(open);
});

it("a reply button that changes the design moves on to the message box", async () => {
  openDesign(silentTv());
  m = await mount(
    <div className="chat">
      <ReplyButtons actions={[{ kind: "allow", what: "sound", label: "Allow sound" }]} latest busy={false} />
      <textarea />
    </div>,
  );
  const b = m.host.querySelector("button")!;
  b.focus();
  await click(b);
  expect(document.activeElement).toBe(m.host.querySelector("textarea"));
});
