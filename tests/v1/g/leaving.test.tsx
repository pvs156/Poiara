// @vitest-environment jsdom
/** Leaving the Simulate tab while a bot runs on its test clock: the bot gets its own time back. With the real device link. */
import { afterEach, it, expect } from "vitest";
import { useState } from "react";
import { hydrationReminder } from "@/behavior/preset";
import { fakeSerialPort } from "@/flash/fakeDevice";
import { currentLink } from "@/flash/linkSession";
import { simulateScript } from "@/sim/script";
import { useDeviceLink } from "@/ui/ext/useDeviceLink";
import { ext } from "@/ui/ext/streams/g";
import { CompareWithBot } from "@/ui/sim/CompareWithBot";
import { designWith } from "../_kit/docs";
import { change, click, mount, type Mounted } from "../_kit/render";

const Mount = ext.mount!;
const t = simulateScript({ ...designWith(["clock", "reminders", "alarm-sound", "dismiss-button"], "pod"), behavior: { rules: [hydrationReminder("water")] }, sim: { script: [{ at: 0, type: "power-on" }, { at: 600, type: "button" }] } });
/** Another part of the page that uses the port, such as the guide's log. */
function Other() {
  const { connect, release } = useDeviceLink();
  return (
    <>
      <button onClick={() => void connect(true)}>Open</button>
      <button onClick={() => void release()}>Close</button>
    </>
  );
}
function Page() {
  const [there, setThere] = useState(true);
  return (
    <>
      <Mount />
      <Other />
      <button onClick={() => setThere(false)}>Leave</button>
      {there && <CompareWithBot timeline={t} />}
    </>
  );
}
let m: Mounted | null = null;
afterEach(async () => {
  await m?.unmount();
  m = null;
  delete (globalThis as { __poiaraTestSerial?: unknown }).__poiaraTestSerial;
});
const soon = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i++) await change(() => new Promise<void>((r) => setTimeout(r, 10)));
  expect(ok()).toBe(true);
};
const button = (name: string) => [...m!.host.querySelectorAll("button")].find((b) => b.textContent === name);

it("sends the test clock off, then lets go of the port", async () => {
  const sent: unknown[] = [];
  const port = fakeSerialPort({ "sim.time": (a) => (sent.push(a), {}) });
  (globalThis as { __poiaraTestSerial?: unknown }).__poiaraTestSerial = port;
  m = await mount(<Page />);
  await click(button("Connect my bot"));
  await soon(() => !!button("Stop comparing"));
  await change(() => port.emit("boot", { rules: 1 }));
  await soon(() => !!button("Set the bot's test clock to Mon 08:59:55"));
  await click(button("Set the bot's test clock to Mon 08:59:55"));
  await soon(() => sent.length === 1);
  await click(button("Leave"));
  await soon(() => sent.length === 2);
  expect(sent[1]).toEqual({ off: true });
  await soon(() => currentLink() === null);
  expect(port.readable).toBeNull();
});

it("a bot that is unplugged leaves nothing holding the port: whoever opens it next can close it", async () => {
  const port = fakeSerialPort({ "sim.time": () => ({}) });
  (globalThis as { __poiaraTestSerial?: unknown }).__poiaraTestSerial = port;
  m = await mount(<Page />);
  await click(button("Connect my bot"));
  await soon(() => !!button("Stop comparing"));
  await change(() => port.unplug());
  await soon(() => !!button("Connect my bot"));
  await click(button("Leave"));
  await click(button("Open"));
  await soon(() => currentLink() !== null);
  await click(button("Close"));
  await soon(() => currentLink() === null);
});
