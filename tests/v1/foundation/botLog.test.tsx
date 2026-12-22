// @vitest-environment jsdom
/** "Your bot says", rebuilt on the device link: the same buttons and text, and one shared port per page. */
import { describe, it, expect, afterEach } from "vitest";
import { act, useEffect, useState } from "react";
import { BotLog } from "@/ui/guide/BotLog";
import { useDeviceLink } from "@/ui/ext/useDeviceLink";
import { fakeSerialPort } from "@/flash/fakeDevice";
import { connectLink, currentLink, releaseLink, withPortReleased } from "@/flash/linkSession";
import { mount, click, type Mounted } from "../_kit/render";
import { texts } from "../_kit/screens";

const g = globalThis as { __poiaraTestSerial?: unknown };
const BUTTON = "See what my bot is saying";
const wait = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const button = (m: Mounted) => [...m.host.querySelectorAll("button")].find((b) => b.textContent === BUTTON) as HTMLButtonElement;
const log = (m: Mounted) => m.host.querySelector('[role="log"]');
const logLines = (m: Mounted) => texts(log(m)?.children ?? []);

let mounted: Mounted[] = [];
const show = async (el = <BotLog />) => {
  const m = await mount(el);
  mounted.push(m);
  return m;
};
afterEach(async () => {
  for (const m of mounted) await m.unmount();
  mounted = [];
  await releaseLink();
  delete g.__poiaraTestSerial;
});

describe("useDeviceLink().connect", () => {
  function Chooser({ pick }: { pick: boolean }) {
    const { link, connect } = useDeviceLink();
    const [fw, setFw] = useState("");
    useEffect(() => {
      let on = true;
      void link?.hello().then((h) => on && setFw(h.ok ? h.data.fw : ""));
      return () => void (on = false);
    }, [link]);
    return (
      <div>
        <button onClick={() => void connect(true, pick)}>Choose</button>
        <output>{link ? fw : "none"}</output>
      </div>
    );
  }
  const twoBots = () => ({ allowed: [fakeSerialPort({}, { hello: { fw: "first" } })], picked: fakeSerialPort({}, { hello: { fw: "second" } }) });
  it("connect(true) uses the one allowed port; connect(true, true) opens the picker and links the picked bot", async () => {
    g.__poiaraTestSerial = twoBots();
    const plain = await show(<Chooser pick={false} />);
    await click(plain.host.querySelector("button"));
    await wait();
    expect(plain.host.querySelector("output")!.textContent).toBe("first");
    await plain.unmount();
    mounted = [];
    await releaseLink();
    g.__poiaraTestSerial = twoBots();
    const picking = await show(<Chooser pick />);
    await click(picking.host.querySelector("button"));
    await wait();
    expect(picking.host.querySelector("output")!.textContent).toBe("second");
  });
  it("picking another bot moves every component on the page to it", async () => {
    g.__poiaraTestSerial = twoBots();
    const a = await show(<Chooser pick={false} />);
    const b = await show(<Chooser pick />);
    await click(a.host.querySelector("button"));
    await wait();
    expect(texts([a.host.querySelector("output")!, b.host.querySelector("output")!])).toEqual(["first", "first"]);
    await click(b.host.querySelector("button"));
    await wait();
    expect(texts([a.host.querySelector("output")!, b.host.querySelector("output")!])).toEqual(["second", "second"]);
  });
});

describe("BotLog", () => {
  it("without Web Serial it says why, and offers no button", async () => {
    const m = await show();
    expect(m.host.textContent).toContain("Chrome or Edge");
    expect(m.host.querySelector("button")).toBeNull();
  });
  it("shows only the button until it is pressed; then the bot's lines, with Copy and Clear", async () => {
    g.__poiaraTestSerial = fakeSerialPort({}, { log: ["Poiara abc · features: clock", "Reminder: stand up"] });
    const m = await show();
    expect(texts(m.host.querySelectorAll("button"))).toEqual([BUTTON]);
    expect(log(m)).toBeNull();
    await click(button(m));
    await wait();
    expect(m.host.querySelector("h2")!.textContent).toBe("Your bot says");
    expect(log(m)!.getAttribute("aria-label")).toBe("Your bot says");
    expect(logLines(m)).toEqual(["Poiara abc · features: clock", "Reminder: stand up"]);
    expect(texts(m.host.querySelectorAll("button"))).toEqual([BUTTON, "Copy", "Clear"]);
    expect(button(m).disabled).toBe(true);
    await click([...m.host.querySelectorAll("button")].find((b) => b.textContent === "Clear"));
    expect(logLines(m)).toEqual([]);
  });
  it("the link's own replies and events are not shown as log lines", async () => {
    const port = fakeSerialPort({});
    g.__poiaraTestSerial = port;
    const m = await show();
    await click(button(m));
    await wait();
    await act(async () => {
      await currentLink()!.request("ping");
      port.emit("button", {});
      port.print("a real line");
    });
    await wait();
    expect(logLines(m)).toEqual(["a real line"]);
  });
  it("works on a port that can only be read (the shape older tests fake)", async () => {
    g.__poiaraTestSerial = fakeSerialPort({}, { readOnly: true, log: ["hello from the bot"] });
    const m = await show();
    await click(button(m));
    await wait();
    expect(logLines(m)).toEqual(["hello from the bot"]);
    expect(currentLink()!.canWrite).toBe(false);
  });
  it("unplugging shows how to reconnect, re-enables the button, and a second press adds to the log", async () => {
    const port = fakeSerialPort({}, { log: ["one line"] });
    g.__poiaraTestSerial = port;
    const m = await show();
    await click(button(m));
    await wait();
    await act(async () => port.unplug());
    await wait();
    expect(logLines(m)).toEqual(["one line", `The bot disconnected. Plug it back in and press ${BUTTON}.`]);
    expect(button(m).disabled).toBe(false);
    await click(button(m));
    await wait();
    expect(logLines(m)).toEqual(["one line", "one line"]);
  });
  it("a busy port says so, and the button stays usable", async () => {
    const port = fakeSerialPort({});
    await port.open({ baudRate: 115200 }); // another tab has it
    g.__poiaraTestSerial = port;
    const m = await show();
    await click(button(m));
    await wait();
    expect(m.host.querySelector('[role="alert"]')!.textContent).toBe("Close other apps or tabs using the bot's USB port, then try again.");
    expect(button(m).disabled).toBe(false);
    await port.close();
  });
  it("autoOpen connects by itself when one port is allowed, and stays quiet when it cannot", async () => {
    g.__poiaraTestSerial = fakeSerialPort({}, { log: ["Poiara abc · body pod"] });
    const m = await show(<BotLog autoOpen />);
    await wait(700);
    expect(logLines(m)).toEqual(["Poiara abc · body pod"]);
    await m.unmount();
    mounted = [];
    await releaseLink();
    g.__poiaraTestSerial = [fakeSerialPort({}), fakeSerialPort({})]; // several: only the button may ask
    const quiet = await show(<BotLog autoOpen />);
    await wait(700);
    expect(log(quiet)).toBeNull();
    expect(quiet.host.querySelector('[role="alert"]')).toBeNull();
    expect(button(quiet).disabled).toBe(false);
  });
  it("two logs on one page share one open port; it is let go when the last one leaves", async () => {
    const port = fakeSerialPort({}, { log: ["boot"] });
    g.__poiaraTestSerial = port;
    const a = await show();
    const b = await show();
    await click(button(a));
    await wait();
    await click(button(b)); // a second open() would throw "already open": this must reuse the link
    await wait();
    expect(b.host.querySelector('[role="alert"]')).toBeNull();
    expect(logLines(a)).toEqual(["boot"]);
    expect(logLines(b)).toEqual(["boot"]); // the later log gets what the link already read
    await a.unmount();
    expect(currentLink()).not.toBeNull();
    await b.unmount();
    mounted = [];
    await wait();
    expect(currentLink()).toBeNull();
    await port.open({ baudRate: 115200 }); // free again
    await port.close();
  });
  it("leaving while the port is still opening does not leave it held", async () => {
    const port = fakeSerialPort({}, { log: ["still here"] });
    const open = port.open.bind(port);
    port.open = async (o) => {
      await new Promise((r) => setTimeout(r, 60));
      return open(o);
    };
    g.__poiaraTestSerial = port;
    const first = await show();
    await click(button(first));
    await first.unmount();
    mounted = [];
    await wait(120);
    expect(currentLink()).toBeNull();
    const second = await show();
    await click(button(second));
    await wait(120);
    expect(logLines(second)).toEqual(["still here"]);
    expect(second.host.querySelector('[role="alert"]')).toBeNull();
  });
  it("when an install takes the port, the log stops reading and its button comes back", async () => {
    g.__poiaraTestSerial = fakeSerialPort({}, { log: ["boot"] });
    const m = await show();
    await click(button(m));
    await wait();
    expect(button(m).disabled).toBe(true);
    await act(async () => {
      await withPortReleased(async () => {});
    });
    await wait();
    expect(button(m).disabled).toBe(false);
    expect(logLines(m)).toEqual(["boot"]); // no "disconnected" note: nothing was unplugged
    expect(await connectLink({ mayAsk: false })).not.toBeNull();
  });
});
