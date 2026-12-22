/**
 * The one open device link per page. Everything that talks to the bot shares it: the bot's log, the guide's device
 * checks, the robot cards. Anything that installs wraps its write in withPortReleased. No React, no zustand
 * (src/ui/ext/useDeviceLink.ts wraps this for React).
 */
import { canFlash } from "./flasher";
import { openDeviceLink, type DeviceLink } from "./deviceLink";

type SerialLike = { getPorts: () => Promise<SerialPort[]>; requestPort: () => Promise<SerialPort> };

/** End-to-end tests set `__poiaraTestSerial` to a fake port, or several (the picker returns the last). Unset in real use. */
function serialApi(): SerialLike | null {
  const fake = (globalThis as { __poiaraTestSerial?: SerialPort | SerialPort[] }).__poiaraTestSerial;
  if (fake) {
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

/**
 * The open link, connecting first if there is none. It reuses the one port the browser already allowed; with none
 * or several it shows the browser's port picker only when `mayAsk` (a button press), and otherwise gives null.
 * Null too when the browser has no Web Serial. Throws what opening the port throws (PortBusyError, a closed picker).
 */
export function connectLink(opts: { mayAsk: boolean }): Promise<DeviceLink | null> {
  if (link) return Promise.resolve(link);
  if (connecting) return connecting;
  const attempt = (async () => {
    if (released) await released;
    if (link) return link;
    const api = serialApi();
    if (!api) return null;
    const ports = await api.getPorts();
    // One allowed port: use it. None or several: only a button press may ask.
    let port: SerialPort | undefined = ports.length === 1 ? ports[0] : undefined;
    if (!port) {
      if (!opts.mayAsk) return null;
      port = await api.requestPort();
    }
    const opened = await openDeviceLink(port);
    opened.onClose(() => {
      if (link !== opened) return;
      link = null;
      notify();
    });
    link = opened;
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
  const open = link;
  if (!open) return;
  link = null;
  notify();
  await open.close();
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
