/**
 * The one open device link per page. Everything that talks to the bot shares it: the bot's log, the guide's device
 * checks, the robot cards. Anything that installs wraps its write in withPortReleased. No React, no zustand
 * (src/ui/ext/useDeviceLink.ts wraps this for React).
 */
import { canFlash } from "./flasher";
import { openDeviceLink, type DeviceLink } from "./deviceLink";

type SerialLike = { getPorts: () => Promise<SerialPort[]>; requestPort: () => Promise<SerialPort> };

/**
 * What tests put in `__poiaraTestSerial` in place of the browser's serial API. Unset in real use.
 * - one port: it is allowed, and the picker returns it;
 * - several ports: all are allowed, and the picker returns the last;
 * - `{ allowed, picked }`: the ports the browser already allows, and the one the picker returns (null: the picker
 *   is closed without a choice). As in the browser, a picked port is allowed from then on.
 */
export type TestSerial = SerialPort | SerialPort[] | { allowed: SerialPort[]; picked: SerialPort | null };

function serialApi(): SerialLike | null {
  const fake = (globalThis as { __poiaraTestSerial?: TestSerial }).__poiaraTestSerial;
  if (fake) {
    if ("allowed" in fake)
      return {
        getPorts: async () => [...fake.allowed],
        requestPort: async () => {
          if (!fake.picked) throw new DOMException("No port selected by the user.", "NotFoundError");
          if (!fake.allowed.includes(fake.picked)) fake.allowed.push(fake.picked);
          return fake.picked;
        },
      };
    const ports = Array.isArray(fake) ? fake : [fake];
    return { getPorts: async () => ports, requestPort: async () => ports[ports.length - 1] };
  }
  if (typeof navigator === "undefined") return null;
  return (navigator as Navigator & { serial?: SerialLike }).serial ?? null;
}

/** Whether this browser can open the bot's USB port at all. */
export function linkSupported(): boolean {
  return !!serialApi() && (canFlash().ok || !!(globalThis as { __poiaraTestSerial?: unknown }).__poiaraTestSerial);
}

let link: DeviceLink | null = null;
/** The port `link` is open on. */
let linkPort: SerialPort | null = null;
let connecting: Promise<DeviceLink | null> | null = null;
/** Settles when the installer is done with the port. */
let released: Promise<void> | null = null;
const subscribers = new Set<() => void>();
const notify = () => {
  for (const fn of [...subscribers]) fn();
};

export function currentLink(): DeviceLink | null {
  return link;
}

/** Called whenever currentLink() changes: connected, released, or the bot went away. */
export function subscribeLink(fn: () => void): () => void {
  subscribers.add(fn);
  return () => void subscribers.delete(fn);
}

/** Forgets the open link, tells the subscribers, and closes it. */
async function closeLink(): Promise<void> {
  const open = link;
  if (!open) return;
  link = null;
  linkPort = null;
  notify();
  await open.close();
}

/**
 * The open link, connecting first if there is none. It reuses the one port the browser already allowed; with none
 * or several it shows the browser's port picker only when `mayAsk` (a button press), and otherwise gives null.
 * Null too when the browser has no Web Serial. Throws what opening the port throws (PortBusyError, a closed picker).
 *
 * `pick` (with `mayAsk`) is "choose a robot": it always shows the picker, even when one port is allowed or a link
 * is already open, so the builder can reach a second bot. The picked bot becomes the page's link; the link that was
 * open is closed first, unless the picked port is the one already linked. If the picker is closed without a choice
 * it throws, and the link that was open stays.
 */
export function connectLink(opts: { mayAsk: boolean; pick?: boolean }): Promise<DeviceLink | null> {
  const pick = !!opts.pick && opts.mayAsk;
  if (link && !pick) return Promise.resolve(link);
  // One attempt at a time. A pick waits for the attempt in flight, then runs its own.
  if (connecting) return pick ? connecting.then(() => connectLink(opts), () => connectLink(opts)) : connecting;
  const attempt = (async () => {
    if (released) await released;
    if (link && !pick) return link;
    const api = serialApi();
    if (!api) return null;
    let port: SerialPort | undefined;
    if (pick) {
      port = await api.requestPort();
      if (link && linkPort === port) return link;
      await closeLink();
    } else {
      const ports = await api.getPorts();
      // One allowed port: use it. None or several: only a button press may ask.
      port = ports.length === 1 ? ports[0] : undefined;
      if (!port) {
        if (!opts.mayAsk) return null;
        port = await api.requestPort();
      }
    }
    const opened = await openDeviceLink(port);
    opened.onClose(() => {
      if (link !== opened) return;
      link = null;
      linkPort = null;
      notify();
    });
    link = opened;
    linkPort = port;
    notify();
    return opened;
  })();
  connecting = attempt;
  const done = () => {
    if (connecting === attempt) connecting = null;
  };
  attempt.then(done, done);
  return attempt;
}

/** Closes the link, if there is one, and lets go of the port. */
export async function releaseLink(): Promise<void> {
  if (connecting) await connecting.catch(() => null);
  await closeLink();
}

/** Runs `fn` with the port free: the installer needs it to itself. Connecting waits until `fn` is done. */
export async function withPortReleased<T>(fn: () => Promise<T>): Promise<T> {
  if (released) await released;
  await releaseLink();
  let finish!: () => void;
  const mine = new Promise<void>((resolve) => (finish = resolve));
  released = mine;
  try {
    return await fn();
  } finally {
    if (released === mine) released = null;
    finish();
  }
}
